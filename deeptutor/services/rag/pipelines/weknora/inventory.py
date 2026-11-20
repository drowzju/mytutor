"""What a connected WeKnora knowledge base actually contains.

Retrieval answers "what does the material say"; it cannot answer "how many
documents are in here" or "list what's in it". For an indexed KB that is a
directory walk; for a WeKnora base it is ``GET
/api/v1/knowledge-bases/{id}/knowledge``, which pages through the base's
documents. This module turns that into the same flat list of names
:mod:`deeptutor.knowledge.manifest` produces for a local KB.

Two properties make it usable from the manifest layer:

* **Blocking.** The manifest is deliberately synchronous (it is called from a
  worker thread and from prompt assembly), so this uses the transport's blocking
  flavour rather than forcing that path async.
* **Cached.** A manifest is rebuilt on every turn's system prompt; without a
  cache that would be a fresh WeKnora round-trip per turn. Entries expire after
  :data:`CACHE_TTL_SECONDS`, and failures are cached briefly too so an
  unreachable server is not retried on every turn.

The traversal is bounded (:data:`MAX_REQUESTS`): a large base must not stall
prompt assembly. When the budget runs out the result is marked incomplete and
the count it feeds is a lower bound, never a confident total.
"""

from __future__ import annotations

from dataclasses import dataclass
import logging
import threading
import time
from typing import Any, Mapping, Optional

from .config import WeKnoraNotConfiguredError, config_from_entry

logger = logging.getLogger(__name__)

# Pages one traversal may fetch. At 100 items per page this covers the first
# 800 documents, which is far past the point where a prompt-side inventory
# stops being useful.
MAX_REQUESTS = 8
PAGE_SIZE = 100

CACHE_TTL_SECONDS = 60.0
# Failures are cached too, briefly, so an unreachable server is not retried on
# every single turn's prompt assembly.
FAILURE_TTL_SECONDS = 30.0

# This runs while a turn's system prompt is being assembled, so it must never be
# what makes a turn feel slow.
TIMEOUT_SECONDS = 6.0


@dataclass(frozen=True, slots=True)
class WeKnoraInventory:
    """A connected WeKnora base's documents, as display names."""

    documents: tuple[str, ...] = ()
    complete: bool = True
    """False when the request budget ran out — ``documents`` is then a prefix."""


class WeKnoraInventoryClient:
    """Blocking reader for WeKnora's document listing.

    Kept separate from :class:`WeKnoraClient` because that one is async and
    request-scoped (retrieval), while the manifest path is synchronous and
    deliberately short-lived.
    """

    def __init__(self, config, *, timeout: float = TIMEOUT_SECONDS) -> None:
        self._config = config
        self._timeout = timeout

    def list_knowledge_sync(
        self,
        knowledge_base_id: str,
        *,
        page: int,
        page_size: int,
        keyword: str = "",
    ) -> tuple[list[dict[str, Any]], Optional[int]]:
        """One page of documents plus the total the server reports, if any."""
        import httpx

        # Re-resolve before every request: the manifest is rebuilt per turn, and
        # a DNS record that changed since the KB was saved must not redirect
        # these reads at a private or metadata address.
        from deeptutor.services.mcp.network import validate_mcp_url

        ok, error = validate_mcp_url(self._config.base_url)
        if not ok:
            raise RuntimeError(f"Unsafe WeKnora server URL: {error}")

        url = f"{self._config.base_url}/api/v1/knowledge-bases/{knowledge_base_id}/knowledge"
        params: dict[str, Any] = {"page": page, "page_size": page_size}
        if keyword:
            params["keyword"] = keyword
        with httpx.Client(
            headers={"Accept": "application/json", "X-API-Key": self._config.api_key},
            timeout=self._timeout,
        ) as client:
            response = client.get(url, params=params)

        if response.status_code >= 400:
            preview = response.text[:300]
            raise RuntimeError(f"WeKnora returned {response.status_code} for {url}: {preview}")
        payload = response.json()
        if not isinstance(payload, dict):
            raise RuntimeError("WeKnora returned an unexpected knowledge listing.")
        data = payload.get("data")
        if not isinstance(data, list):
            raise RuntimeError("WeKnora returned an unexpected knowledge listing.")
        total = payload.get("total")
        return [item for item in data if isinstance(item, dict)], total if isinstance(total, int) else None


# key -> (expires_at, inventory or None). ``None`` is a cached *failure*.
_CACHE: dict[str, tuple[float, Optional[WeKnoraInventory]]] = {}
_CACHE_LOCK = threading.Lock()

# Distinguishes "nothing cached" from "a cached failure", which is itself a
# ``None`` result worth honouring.
_MISS = object()


def read_inventory(
    entry: Mapping[str, Any],
    *,
    client_factory=None,
    use_cache: bool = True,
) -> Optional[WeKnoraInventory]:
    """Return the inventory of the WeKnora base *entry* points at.

    ``None`` means "cannot be determined" (missing connection fields, unsafe or
    unreachable server) — distinct from an empty base, which is an empty
    inventory. ``client_factory`` (config → client) is the test seam.
    """
    try:
        config = config_from_entry(dict(entry))
    except WeKnoraNotConfiguredError:
        return None

    cache_key = f"{config.base_url}|{config.knowledge_base_id}"
    if use_cache:
        cached = _cached(cache_key)
        if cached is not _MISS:
            return cached  # type: ignore[return-value]

    if client_factory is not None:
        client = client_factory(config)
    else:
        client = WeKnoraInventoryClient(config, timeout=TIMEOUT_SECONDS)

    try:
        inventory = _traverse(client, config.knowledge_base_id)
    except Exception as exc:
        logger.warning(
            "Could not read the WeKnora document inventory for '%s' (%s)",
            config.knowledge_base_id,
            type(exc).__name__,
        )
        if use_cache:
            _store(cache_key, None, ttl=FAILURE_TTL_SECONDS)
        return None

    if use_cache:
        _store(cache_key, inventory, ttl=CACHE_TTL_SECONDS)
    return inventory


def clear_cache() -> None:
    """Drop every cached inventory (used by tests and after a KB is re-bound)."""
    with _CACHE_LOCK:
        _CACHE.clear()


def _traverse(client, knowledge_base_id: str) -> WeKnoraInventory:
    """Page through the base's documents, flattening folder paths."""
    documents: list[str] = []
    page = 1
    total: Optional[int] = None
    truncated = False

    while True:
        if page > MAX_REQUESTS:
            truncated = True
            break
        batch, reported_total = client.list_knowledge_sync(
            knowledge_base_id,
            page=page,
            page_size=PAGE_SIZE,
        )
        if reported_total is not None:
            total = reported_total
        for item in batch:
            name = _document_name(item)
            if name:
                documents.append(name)
        if len(batch) < PAGE_SIZE:
            break
        if total is not None and len(documents) >= total:
            break
        page += 1

    complete = not truncated and (total is None or len(documents) >= total)
    return WeKnoraInventory(documents=tuple(documents), complete=complete)


def _document_name(item: Mapping[str, Any]) -> str:
    """A readable name for one knowledge item.

    ``title`` is what WeKnora shows in its own UI; ``file_name`` is the
    original upload name and is the fallback for items without a title.
    """
    title = str(item.get("title") or "").strip()
    file_name = str(item.get("file_name") or "").strip()
    name = title or file_name or str(item.get("id") or "").strip()
    folder = str(item.get("folder_path") or "").strip().strip("/")
    if folder and folder != "/":
        return f"{folder}/{name}"
    return name


def _cached(key: str) -> Any:
    """The cached value, or :data:`_MISS` when absent or expired."""
    now = time.monotonic()
    with _CACHE_LOCK:
        hit = _CACHE.get(key)
        if hit is None:
            return _MISS
        expires_at, inventory = hit
        if now >= expires_at:
            _CACHE.pop(key, None)
            return _MISS
        return inventory


def _store(key: str, inventory: Optional[WeKnoraInventory], *, ttl: float) -> None:
    with _CACHE_LOCK:
        _CACHE[key] = (time.monotonic() + ttl, inventory)


__all__ = [
    "CACHE_TTL_SECONDS",
    "FAILURE_TTL_SECONDS",
    "MAX_REQUESTS",
    "PAGE_SIZE",
    "TIMEOUT_SECONDS",
    "WeKnoraInventory",
    "clear_cache",
    "read_inventory",
]

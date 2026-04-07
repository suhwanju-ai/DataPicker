"""
DataPicker v2.0 — FastAPI Backend
"""

import uuid
import io
import csv
import datetime
from urllib.parse import urlparse
from typing import Optional

from fastapi import FastAPI, HTTPException, Query
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import StreamingResponse
from pydantic import BaseModel
from sqlalchemy import (
    create_engine,
    Column,
    String,
    Text,
    DateTime,
    func,
)
from sqlalchemy.orm import declarative_base, sessionmaker
import uvicorn

# ---------------------------------------------------------------------------
# SQLAlchemy setup
# ---------------------------------------------------------------------------

DATABASE_URL = "sqlite:///datapicker.db"

engine = create_engine(DATABASE_URL, connect_args={"check_same_thread": False})
SessionLocal = sessionmaker(autocommit=False, autoflush=False, bind=engine)
Base = declarative_base()


class CollectedItem(Base):
    __tablename__ = "collected_items"

    id = Column(String(36), primary_key=True, default=lambda: str(uuid.uuid4()))
    type = Column(String(20), default="text")
    text = Column(Text, nullable=True)
    tag = Column(String(50), nullable=True)
    category = Column(String(20), default="일반")
    memo = Column(Text, nullable=True)
    url = Column(Text, nullable=True)
    domain = Column(String(255), nullable=True, index=True)
    path = Column(String(500), nullable=True)
    title = Column(String(500), nullable=True)
    href = Column(Text, nullable=True)
    src = Column(Text, nullable=True)
    selector = Column(String(500), nullable=True)
    xhr_url = Column(Text, nullable=True)
    collected_at = Column(DateTime, default=datetime.datetime.utcnow, index=True)


# ---------------------------------------------------------------------------
# Pydantic models
# ---------------------------------------------------------------------------


class CollectRequest(BaseModel):
    type: str = "text"
    text: Optional[str] = None
    tag: Optional[str] = None
    category: str = "일반"
    memo: Optional[str] = None
    url: Optional[str] = None
    title: Optional[str] = None
    href: Optional[str] = None
    src: Optional[str] = None
    selector: Optional[str] = None
    xhr_url: Optional[str] = None
    timestamp: Optional[str] = None


# ---------------------------------------------------------------------------
# Helper functions
# ---------------------------------------------------------------------------


def extract_domain(url: str) -> str:
    try:
        return urlparse(url).netloc or ""
    except Exception:
        return ""


def extract_path(url: str) -> str:
    try:
        return urlparse(url).path or "/"
    except Exception:
        return "/"


def item_to_dict(item: CollectedItem) -> dict:
    return {
        "id": item.id,
        "type": item.type,
        "text": item.text,
        "tag": item.tag,
        "category": item.category,
        "memo": item.memo,
        "url": item.url,
        "domain": item.domain,
        "path": item.path,
        "title": item.title,
        "href": item.href,
        "src": item.src,
        "selector": item.selector,
        "xhr_url": item.xhr_url,
        "collected_at": item.collected_at.isoformat() if item.collected_at else None,
    }


# ---------------------------------------------------------------------------
# FastAPI app
# ---------------------------------------------------------------------------

app = FastAPI(title="DataPicker v2.0")

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


@app.on_event("startup")
def on_startup():
    Base.metadata.create_all(bind=engine)


# ---------------------------------------------------------------------------
# Endpoints
# ---------------------------------------------------------------------------


@app.post("/api/collect")
def collect_item(req: CollectRequest):
    db = SessionLocal()
    try:
        item = CollectedItem(
            id=str(uuid.uuid4()),
            type=req.type,
            text=req.text,
            tag=req.tag,
            category=req.category,
            memo=req.memo,
            url=req.url,
            domain=extract_domain(req.url) if req.url else None,
            path=extract_path(req.url) if req.url else None,
            title=req.title,
            href=req.href,
            src=None,
            selector=req.selector,
            xhr_url=req.xhr_url,
            collected_at=datetime.datetime.utcnow(),
        )
        db.add(item)
        db.commit()
        db.refresh(item)
        return {"status": "ok", "id": item.id}
    finally:
        db.close()


@app.get("/api/stats")
def get_stats():
    db = SessionLocal()
    try:
        total = db.query(func.count(CollectedItem.id)).scalar()

        today_start = datetime.datetime.utcnow().replace(
            hour=0, minute=0, second=0, microsecond=0
        )
        today_count = (
            db.query(func.count(CollectedItem.id))
            .filter(CollectedItem.collected_at >= today_start)
            .scalar()
        )

        recent_items = (
            db.query(CollectedItem)
            .order_by(CollectedItem.collected_at.desc())
            .limit(5)
            .all()
        )

        return {
            "total": total,
            "today": today_count,
            "recent": [item_to_dict(i) for i in recent_items],
        }
    finally:
        db.close()


@app.get("/api/items")
def get_items():
    db = SessionLocal()
    try:
        items = (
            db.query(CollectedItem)
            .order_by(CollectedItem.collected_at.desc())
            .all()
        )
        return [item_to_dict(i) for i in items]
    finally:
        db.close()


@app.delete("/api/items/{item_id}")
def delete_item(item_id: str):
    db = SessionLocal()
    try:
        item = db.query(CollectedItem).filter(CollectedItem.id == item_id).first()
        if not item:
            raise HTTPException(status_code=404, detail="Item not found")
        db.delete(item)
        db.commit()
        return {"status": "ok"}
    finally:
        db.close()


@app.get("/api/export/csv")
def export_csv():
    db = SessionLocal()
    try:
        items = (
            db.query(CollectedItem)
            .order_by(CollectedItem.collected_at.desc())
            .all()
        )

        output = io.StringIO()
        output.write("\ufeff")  # UTF-8 BOM
        writer = csv.writer(output)
        writer.writerow(
            ["ID", "유형", "텍스트", "카테고리", "메모", "URL", "제목", "셀렉터", "XHR URL", "수집일시"]
        )
        for item in items:
            writer.writerow([
                item.id,
                item.type,
                item.text or "",
                item.category or "",
                item.memo or "",
                item.url or "",
                item.title or "",
                item.selector or "",
                item.xhr_url or "",
                item.collected_at.isoformat() if item.collected_at else "",
            ])

        output.seek(0)
        return StreamingResponse(
            iter([output.getvalue()]),
            media_type="text/csv; charset=utf-8",
            headers={
                "Content-Disposition": "attachment; filename=datapicker_export.csv"
            },
        )
    finally:
        db.close()


@app.get("/api/sites")
def get_sites():
    db = SessionLocal()
    try:
        items = (
            db.query(CollectedItem)
            .filter(CollectedItem.domain.isnot(None), CollectedItem.domain != "")
            .order_by(CollectedItem.collected_at.desc())
            .all()
        )

        sites_map: dict = {}
        for item in items:
            domain = item.domain
            if domain not in sites_map:
                sites_map[domain] = {
                    "domain": domain,
                    "count": 0,
                    "categories": {},
                    "last_saved": item.collected_at.isoformat() if item.collected_at else None,
                    "page_titles": [],
                }
            site = sites_map[domain]
            site["count"] += 1

            cat = item.category or "일반"
            site["categories"][cat] = site["categories"].get(cat, 0) + 1

            if item.title and item.title not in site["page_titles"] and len(site["page_titles"]) < 5:
                site["page_titles"].append(item.title)

        sites_list = sorted(
            sites_map.values(),
            key=lambda s: s["last_saved"] or "",
            reverse=True,
        )

        return {
            "total_sites": len(sites_list),
            "sites": sites_list,
        }
    finally:
        db.close()


@app.get("/api/sites/{domain}/items")
def get_site_items(
    domain: str,
    category: Optional[str] = Query(None),
    search: Optional[str] = Query(None),
    page: int = Query(1, ge=1),
    size: int = Query(30, ge=1, le=200),
):
    db = SessionLocal()
    try:
        query = db.query(CollectedItem).filter(
            (CollectedItem.domain == domain) | (CollectedItem.url.contains(domain))
        )

        if category:
            query = query.filter(CollectedItem.category == category)

        if search:
            like_pattern = f"%{search}%"
            query = query.filter(
                (CollectedItem.text.like(like_pattern))
                | (CollectedItem.memo.like(like_pattern))
            )

        total = query.count()

        # Category counts (before pagination)
        all_items_for_counts = query.all()
        category_counts: dict = {}
        for item in all_items_for_counts:
            cat = item.category or "일반"
            category_counts[cat] = category_counts.get(cat, 0) + 1

        # Paginate
        offset = (page - 1) * size
        items = (
            query.order_by(CollectedItem.collected_at.desc())
            .offset(offset)
            .limit(size)
            .all()
        )

        return {
            "domain": domain,
            "total": total,
            "page": page,
            "category_counts": category_counts,
            "items": [
                {
                    "id": i.id,
                    "type": i.type,
                    "text": i.text,
                    "tag": i.tag,
                    "category": i.category,
                    "memo": i.memo,
                    "url": i.url,
                    "title": i.title,
                    "href": i.href,
                    "selector": i.selector,
                    "xhr_url": i.xhr_url,
                    "collected_at": i.collected_at.isoformat() if i.collected_at else None,
                }
                for i in items
            ],
        }
    finally:
        db.close()


@app.get("/api/sites/{domain}/export")
def export_site_csv(domain: str):
    db = SessionLocal()
    try:
        items = (
            db.query(CollectedItem)
            .filter(
                (CollectedItem.domain == domain) | (CollectedItem.url.contains(domain))
            )
            .order_by(CollectedItem.collected_at.desc())
            .all()
        )

        output = io.StringIO()
        output.write("\ufeff")  # UTF-8 BOM
        writer = csv.writer(output)
        writer.writerow(
            ["ID", "유형", "텍스트", "카테고리", "메모", "URL", "제목", "셀렉터", "XHR URL", "수집일시"]
        )
        for item in items:
            writer.writerow([
                item.id,
                item.type,
                item.text or "",
                item.category or "",
                item.memo or "",
                item.url or "",
                item.title or "",
                item.selector or "",
                item.xhr_url or "",
                item.collected_at.isoformat() if item.collected_at else "",
            ])

        safe_domain = domain.replace(".", "_").replace(":", "_").replace("/", "_")
        output.seek(0)
        return StreamingResponse(
            iter([output.getvalue()]),
            media_type="text/csv; charset=utf-8",
            headers={
                "Content-Disposition": f"attachment; filename=datapicker_{safe_domain}.csv"
            },
        )
    finally:
        db.close()


# ---------------------------------------------------------------------------
# Main
# ---------------------------------------------------------------------------

if __name__ == "__main__":
    uvicorn.run(app, host="0.0.0.0", port=8002)

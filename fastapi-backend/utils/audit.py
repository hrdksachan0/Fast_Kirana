"""
Centralized Admin Audit Logger for FastMinute FastAPI Backend.
Records every sensitive admin mutation (banners, serviceability, settings,
roles, force-logout, etc.) into `admin_audit_logs` with actor identity,
real client IP, user-agent, and structured JSON details.
"""

import json
import uuid
import asyncio
import logging
from datetime import datetime
from typing import Any, Dict, Optional

from fastapi import Request
from sqlalchemy import text
from sqlalchemy.ext.asyncio import AsyncSession

logger = logging.getLogger("admin_audit")

SUPER_ADMIN_OWNER_USER_ID = "cmtonjafz0000toidff0801s5"
HIGH_RISK_RESOURCES = {
    "BANNER",
    "SERVICEABILITY_HUB",
    "SERVICEABILITY_RESTAURANT",
    "SERVICEABILITY_GLOBAL",
    "USER_ROLE",
    "SETTINGS",
    "COUPON",
    "PUSH_NOTIFICATION",
    "CUSTOMERS_EXPORT",
    "PRODUCTS_EXPORT",
    "FORCE_LOGOUT_ADMINS",
}


async def _send_owner_security_alert(
    actor: Dict[str, Optional[str]],
    action: str,
    resource: str,
    target_id: Optional[str],
    store_id: Optional[str],
    client_ip: str,
) -> None:
    """Fire-and-forget Push alert to Super Admin owner for high-risk admin mutations."""
    try:
        from utils.push import send_push_notification
        actor_label = actor.get("name") or actor.get("email") or "Admin"
        actor_phone = actor.get("phone") or "N/A"
        title = f"🚨 Admin Alert: {resource} ({action})"
        body = f"{actor_label} ({actor_phone}) | IP: {client_ip}"
        if store_id:
            body += f" | Hub: {store_id}"
        await send_push_notification(
            user_id=SUPER_ADMIN_OWNER_USER_ID,
            title=title,
            body=body,
            data={
                "type": "SECURITY_ALERT",
                "resource": resource,
                "action": action,
                "targetId": target_id or "",
                "storeId": store_id or "",
            },
        )
    except Exception as exc:
        logger.warning(f"[ADMIN_AUDIT] Owner alert push failed: {exc}")


def extract_actor_info(current_admin: Any) -> Dict[str, Optional[str]]:
    if isinstance(current_admin, dict):
        assigned = current_admin.get("assignedStoreId")
        return {
            "id": str(current_admin.get("id") or current_admin.get("sub") or "") or None,
            "name": current_admin.get("name"),
            "phone": current_admin.get("phone"),
            "email": current_admin.get("email"),
            "role": str(current_admin.get("role") or "ADMIN"),
            "assignedStoreId": str(assigned).strip() if assigned else None,
        }
    assigned = getattr(current_admin, "assignedStoreId", None)
    return {
        "id": str(getattr(current_admin, "id", "") or "") or None,
        "name": getattr(current_admin, "name", None),
        "phone": getattr(current_admin, "phone", None),
        "email": getattr(current_admin, "email", None),
        "role": str(getattr(current_admin, "role", "ADMIN") or "ADMIN"),
        "assignedStoreId": str(assigned).strip() if assigned else None,
    }


def extract_client_meta(request: Optional[Request]) -> Dict[str, str]:
    if request is None:
        return {"ip": "unknown", "userAgent": "unknown"}
    xff = request.headers.get("x-forwarded-for") or ""
    real_ip = (
        request.headers.get("cf-connecting-ip")
        or (xff.split(",")[0].strip() if xff else "")
        or request.headers.get("x-real-ip")
        or (request.client.host if request.client else "unknown")
    )
    ua = (request.headers.get("user-agent") or "unknown")[:300]
    return {"ip": real_ip or "unknown", "userAgent": ua}


def is_super_admin(current_admin: Any) -> bool:
    """Super Admin has ADMIN/SUPER_ADMIN role and NO hub restriction (assignedStoreId is None)."""
    actor = extract_actor_info(current_admin)
    return actor["role"].upper() in ("ADMIN", "SUPER_ADMIN") and not actor["assignedStoreId"]


async def log_admin_action(
    db: AsyncSession,
    current_admin: Any,
    action: str,
    resource: str,
    target_id: Optional[str] = None,
    store_id: Optional[str] = None,
    details: Optional[Dict[str, Any]] = None,
    request: Optional[Request] = None,
) -> None:
    """Persist an admin audit event to `admin_audit_logs` and emit structured log."""
    actor = extract_actor_info(current_admin)
    client = extract_client_meta(request)
    log_id = f"aud_{uuid.uuid4().hex[:20]}"
    details_json = json.dumps(details or {}, default=str)

    logger.warning(
        f"[ADMIN_AUDIT] action={action} resource={resource} target={target_id} store={store_id} "
        f"actor_id={actor['id']} actor_name={actor['name']!r} actor_phone={actor['phone']!r} "
        f"ip={client['ip']}"
    )

    try:
        await db.execute(
            text(
                """
                INSERT INTO admin_audit_logs
                    (id, actor_id, actor_name, actor_phone, actor_email, action, resource, target_id, store_id, details, client_ip, user_agent, created_at)
                VALUES
                    (:id, :actor_id, :actor_name, :actor_phone, :actor_email, :action, :resource, :target_id, :store_id, CAST(:details AS jsonb), :client_ip, :user_agent, :created_at)
                """
            ),
            {
                "id": log_id,
                "actor_id": actor["id"],
                "actor_name": actor["name"],
                "actor_phone": actor["phone"],
                "actor_email": actor["email"],
                "action": action,
                "resource": resource,
                "target_id": target_id,
                "store_id": store_id,
                "details": details_json,
                "client_ip": client["ip"],
                "user_agent": client["userAgent"],
                "created_at": datetime.utcnow(),
            },
        )
        await db.commit()
        if resource.upper() in HIGH_RISK_RESOURCES:
            try:
                asyncio.create_task(
                    _send_owner_security_alert(actor, action, resource, target_id, store_id, client["ip"])
                )
            except Exception:
                pass
    except Exception as exc:
        try:
            await db.rollback()
        except Exception:
            pass
        logger.warning(f"[ADMIN_AUDIT] Failed to persist audit log ({action}/{resource}): {exc}")

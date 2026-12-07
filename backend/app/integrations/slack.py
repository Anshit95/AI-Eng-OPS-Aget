import hmac
import hashlib
import secrets
import time
from typing import Dict, Any, Optional
import httpx
from backend.app.core.config import settings


def sign_approval_action(
    action_id: int,
    decision: str,
    expires_at: int,
    nonce: str = "",
    approver_email: str = "",
) -> str:
    """Create HMAC-SHA256 signature for single-use Slack approve/reject POST callbacks."""
    if not settings.SLACK_SIGNING_SECRET:
        raise RuntimeError("SLACK_SIGNING_SECRET must be configured before signing Slack callbacks.")
    msg = f"{action_id}:{decision}:{expires_at}:{nonce}:{approver_email}".encode("utf-8")
    return hmac.new(settings.SLACK_SIGNING_SECRET.encode("utf-8"), msg, hashlib.sha256).hexdigest()


def verify_approval_signature(
    action_id: int,
    decision: str,
    expires_at: int,
    signature: str,
    nonce: str = "",
    approver_email: str = "",
) -> bool:
    if not settings.SLACK_SIGNING_SECRET or decision not in {"approve", "reject"}:
        return False
    if int(time.time()) > expires_at or not nonce:
        return False
    expected = sign_approval_action(action_id, decision, expires_at, nonce=nonce, approver_email=approver_email)
    return hmac.compare_digest(expected, signature)


def send_slack_approval_notification(
    action_id: int,
    action_type: str,
    target_resource: str,
    summary: str,
    base_url: str = "http://localhost:8000",
    approver_email: Optional[str] = None,
) -> Dict[str, Any]:
    """
    Build/send a Slack webhook notification containing single-use signed POST callback metadata.
    Returns payload preview if SLACK_WEBHOOK_URL is not configured.
    """
    expires = int(time.time()) + 3600
    nonce_approve = secrets.token_urlsafe(16)
    nonce_reject = secrets.token_urlsafe(16)
    target_approver = approver_email or ""
    sig_approve = sign_approval_action(action_id, "approve", expires, nonce=nonce_approve, approver_email=target_approver)
    sig_reject = sign_approval_action(action_id, "reject", expires, nonce=nonce_reject, approver_email=target_approver)

    callback_url = f"{base_url}/api/v1/actions/{action_id}/slack-callback"
    payload = {
        "text": f"NexaTech Ops Approval Required: {action_type} on {target_resource}",
        "callback_endpoint": callback_url,
        "approve_payload": {
            "decision": "approve",
            "expires": expires,
            "nonce": nonce_approve,
            "approver_email": target_approver,
            "sig": sig_approve,
        },
        "reject_payload": {
            "decision": "reject",
            "expires": expires,
            "nonce": nonce_reject,
            "approver_email": target_approver,
            "sig": sig_reject,
        },
        "blocks": [
            {
                "type": "section",
                "text": {
                    "type": "mrkdwn",
                    "text": f"*Action #{action_id}:* `{action_type}` on `{target_resource}`\n{summary}",
                },
            }
        ],
    }

    if not settings.SLACK_WEBHOOK_URL:
        return {"sent": False, "mode": "DRY_PREVIEW_NO_WEBHOOK", "payload": payload}

    try:
        resp = httpx.post(settings.SLACK_WEBHOOK_URL, json=payload, timeout=5.0)
        return {"sent": resp.status_code in (200, 204), "status_code": resp.status_code, "payload": payload}
    except Exception as e:
        return {"sent": False, "error": str(e), "payload": payload}

import hmac
import hashlib
import time
from typing import Dict, Any
import httpx
from backend.app.core.config import settings

def sign_approval_action(action_id: int, decision: str, expires_at: int) -> str:
    """Create HMAC-SHA256 signature for Slack approve/reject callback links."""
    msg = f"{action_id}:{decision}:{expires_at}".encode("utf-8")
    return hmac.new(settings.SLACK_SIGNING_SECRET.encode("utf-8"), msg, hashlib.sha256).hexdigest()

def verify_approval_signature(action_id: int, decision: str, expires_at: int, signature: str) -> bool:
    if int(time.time()) > expires_at:
        return False
    expected = sign_approval_action(action_id, decision, expires_at)
    return hmac.compare_digest(expected, signature)

def send_slack_approval_notification(
    action_id: int,
    action_type: str,
    target_resource: str,
    summary: str,
    base_url: str = "http://localhost:8000",
) -> Dict[str, Any]:
    """
    Send a Slack webhook notification with HMAC-signed approve/reject links.
    Returns payload preview if SLACK_WEBHOOK_URL is not configured.
    """
    expires = int(time.time()) + 3600
    sig_approve = sign_approval_action(action_id, "approve", expires)
    sig_reject = sign_approval_action(action_id, "reject", expires)

    approve_url = f"{base_url}/api/v1/actions/{action_id}/slack-callback?decision=approve&expires={expires}&sig={sig_approve}"
    reject_url = f"{base_url}/api/v1/actions/{action_id}/slack-callback?decision=reject&expires={expires}&sig={sig_reject}"

    payload = {
        "text": f"NexaTech Ops Approval Required: {action_type} on {target_resource}",
        "blocks": [
            {
                "type": "section",
                "text": {
                    "type": "mrkdwn",
                    "text": f"*Action #{action_id}:* `{action_type}` on `{target_resource}`\n{summary}",
                },
            },
            {
                "type": "section",
                "text": {
                    "type": "mrkdwn",
                    "text": f"<{approve_url}|Approve Action> | <{reject_url}|Reject Action>",
                },
            },
        ],
    }

    if not settings.SLACK_WEBHOOK_URL:
        return {"sent": False, "mode": "DRY_PREVIEW_NO_WEBHOOK", "payload": payload}

    try:
        resp = httpx.post(settings.SLACK_WEBHOOK_URL, json=payload, timeout=5.0)
        return {"sent": resp.status_code in (200, 201, 204), "status_code": resp.status_code}
    except Exception as e:
        return {"sent": False, "error": str(e)}

from starlette.responses import JSONResponse


class BodyLimitMiddleware:
    """Bound uploads before multipart parsing, including chunked requests."""

    def __init__(self, app):
        self.app = app

    async def __call__(self, scope, receive, send):
        if scope["type"] != "http":
            return await self.app(scope, receive, send)
        path = scope.get("path", "")
        maximum = (
            10 if "/exports/restore" in path else 2 if "/imports/" in path else 1
        ) * 1024 * 1024 + 65536
        headers = dict(scope.get("headers", []))
        try:
            content_length = int(headers.get(b"content-length", b"0"))
        except ValueError:
            return await JSONResponse({"detail": "Invalid Content-Length"}, status_code=400)(
                scope, receive, send
            )
        if content_length > maximum:
            return await JSONResponse(
                {"detail": "Request body exceeds the upload size limit"}, status_code=413
            )(scope, receive, send)
        consumed = 0
        response_started = False
        too_large = False

        async def limited_receive():
            nonlocal consumed, too_large
            message = await receive()
            if message["type"] == "http.request":
                consumed += len(message.get("body", b""))
                if consumed > maximum:
                    too_large = True
                    from starlette.exceptions import HTTPException

                    raise HTTPException(413, "Request body exceeds the upload size limit")
            return message

        async def limited_send(message):
            nonlocal response_started
            if too_large and not response_started and message["type"] == "http.response.start":
                message["status"] = 413
            if message["type"] == "http.response.start":
                response_started = True
            await send(message)

        await self.app(scope, limited_receive, limited_send)

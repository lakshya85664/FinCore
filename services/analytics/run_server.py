import asyncio
import sys

import uvicorn

from app.core.config import get_settings


async def main():
    settings = get_settings()

    config = uvicorn.Config(
        app="app.main:app",
        host=(
            "0.0.0.0"
            if settings.running_in_docker
            else "127.0.0.1"
        ),
        port=(
            8000
            if settings.running_in_docker
            else settings.analytics_port
        ),
        log_level="info",
        reload=False,
    )

    server = uvicorn.Server(config)

    await server.serve()


if __name__ == "__main__":
    if sys.platform == "win32":
        asyncio.run(
            main(),
            loop_factory=asyncio.SelectorEventLoop,
        )
    else:
        asyncio.run(main())
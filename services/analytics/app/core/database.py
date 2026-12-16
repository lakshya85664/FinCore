from contextlib import asynccontextmanager

from psycopg.rows import dict_row
from psycopg_pool import AsyncConnectionPool

from app.core.config import get_settings


pool: AsyncConnectionPool | None = None


async def open_database():
    global pool

    settings = get_settings()

    pool = AsyncConnectionPool(
        conninfo=settings.resolved_database_url,
        min_size=1,
        max_size=5,
        timeout=5,
        open=False,
        kwargs={"row_factory": dict_row},
    )

    await pool.open()
    await pool.wait(timeout=10)


async def close_database():
    global pool

    if pool is not None:
        await pool.close()
        pool = None


@asynccontextmanager
async def database_connection():
    if pool is None:
        raise RuntimeError("Database pool is not initialized")

    async with pool.connection() as connection:
        yield connection


async def database_ready() -> bool:
    try:
        async with database_connection() as connection:
            cursor = await connection.execute("SELECT 1 AS ready")
            result = await cursor.fetchone()

            return result is not None and result["ready"] == 1

    except Exception:
        return False

FROM python:3.13-alpine AS builder

ENV PIP_DISABLE_PIP_VERSION_CHECK=1
ENV PIP_NO_CACHE_DIR=1

WORKDIR /build

COPY requirements-lock.txt ./

RUN python -m venv /opt/venv

ENV PATH="/opt/venv/bin:$PATH"

RUN python -m pip install --upgrade pip && \
    python -m pip install --only-binary=:all: -r requirements-lock.txt && \
    python -m pip check

# Remove the installer from the application environment.
RUN python -m pip uninstall -y pip


FROM python:3.13-alpine AS runtime

ENV PYTHONDONTWRITEBYTECODE=1
ENV PYTHONUNBUFFERED=1
ENV RUNNING_IN_DOCKER=true
ENV ANALYTICS_PORT=8000
ENV PATH="/opt/venv/bin:$PATH"

# Apply available operating system security updates.
RUN apk upgrade --no-cache

# Remove unnecessary Python packaging tools.
RUN /usr/local/bin/python -m pip uninstall -y pip && \
    rm -rf /usr/local/lib/python3.13/ensurepip

# Create an unprivileged application user.
RUN addgroup -S fincore && \
    adduser -S -G fincore fincore

WORKDIR /app

COPY --from=builder /opt/venv /opt/venv

COPY --chown=fincore:fincore app ./app
COPY --chown=fincore:fincore prompts ./prompts
COPY --chown=fincore:fincore datasets ./datasets
COPY --chown=fincore:fincore run_server.py ./

USER fincore

EXPOSE 8000

HEALTHCHECK --interval=30s --timeout=5s --start-period=30s --retries=3 \
  CMD python -c "import urllib.request; urllib.request.urlopen('http://127.0.0.1:8000/health', timeout=4)"

CMD ["python", "run_server.py"]

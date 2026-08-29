# MedGuard agent — Cloud Run image.
# Cloud Run sets PORT; uvicorn binds it below on 0.0.0.0.
# Pinned to a specific patch tag for reproducible builds — bump deliberately.
FROM python:3.12.8-slim

WORKDIR /app

COPY requirements.txt ./
RUN pip install --no-cache-dir -r requirements.txt

COPY . .

ENV PYTHONUNBUFFERED=1
EXPOSE 8080

# Drop root — the python image ships no non-root user, so make one.
RUN useradd --create-home --uid 1000 agent
USER agent

# Shell form: Cloud Run injects PORT at runtime and it must expand.
CMD uvicorn server:app --host 0.0.0.0 --port ${PORT:-8080}

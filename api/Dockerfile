FROM python:3.12-slim

WORKDIR /app

RUN pip install --no-cache-dir flask==3.0.3 gunicorn==22.0.0

COPY app.py /app/app.py

# 配置文件通过 volume 挂载到 /app/config.json（含 GitHub Token，不进镜像）
ENV LI_API_CONFIG=/app/config.json
ENV PORT=5115

EXPOSE 5115

CMD ["python", "/app/app.py"]

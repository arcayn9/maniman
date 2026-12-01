FROM python:3.14.4-slim@sha256:2ca02f32b4d9d893863367ce07ec1972819f476dd38d8612f2a9cb6a41cbb727
ENV PYTHONUNBUFFERED=1 PYTHONDONTWRITEBYTECODE=1
WORKDIR /app
COPY requirements-converter.lock /app/
COPY services/statement_converter/requirements.txt /app/service-requirements.txt
RUN pip install --no-cache-dir --only-binary=:all: -r requirements-converter.lock -r service-requirements.txt
COPY tools/statement_converter/__init__.py tools/statement_converter/converter.py tools/statement_converter/hdfc_savings.py tools/statement_converter/icici_savings.py /app/tools/statement_converter/
COPY services/statement_converter/job.py services/statement_converter/profile.json /app/services/statement_converter/
USER 65532:65532
EXPOSE 8080
CMD ["python", "-m", "services.statement_converter.job"]

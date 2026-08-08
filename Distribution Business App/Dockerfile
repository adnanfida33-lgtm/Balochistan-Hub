# Use official Python slim image as base
FROM python:3.11-slim

# Set environment variables
ENV PYTHONDONTWRITEBYTECODE=1
ENV PYTHONUNBUFFERED=1
ENV PORT=8000
ENV LOCAL_EXCEL_PATH=/app/Distribution_Business_Tracker_Sheet.xlsx

# Set working directory
WORKDIR /app

# Install system dependencies
RUN apt-get update && apt-get install -y --no-install-recommends \
    build-essential \
    && rm -rf /var/lib/apt/lists/*

# Copy dependencies list and install
# We write dependencies directly here to keep it simple and clean
RUN pip install --no-cache-dir \
    fastapi==0.141.1 \
    uvicorn==0.52.1 \
    pandas==3.0.5 \
    openpyxl==3.1.5 \
    gspread==6.2.1 \
    google-auth==2.56.3 \
    requests==2.34.2

# Copy project files
COPY ./backend /app/backend
COPY ./frontend /app/frontend

# Expose port
EXPOSE 8000

# Start command
CMD ["sh", "-c", "uvicorn backend.main:app --host 0.0.0.0 --port ${PORT}"]

# Balochistan Distribution Business Tracker - Deployment Guide

This guide covers how to run the application locally, connect it securely to your live Google Sheet, and deploy it permanently to the internet.

---

## 1. Connect to Live Google Sheets (GCP Console Credentials)

To synchronize the web application with your live Google Sheet:

### Step A: Create a Service Account
1. Open the [Google Cloud Console](https://console.cloud.google.com/).
2. Create a new project (e.g., `Balochistan-Distribution-Hub`).
3. In the sidebar, navigate to **APIs & Services** > **Library**.
4. Search for and enable the **Google Sheets API** and **Google Drive API** for your project.
5. Go to **APIs & Services** > **Credentials**.
6. Click **+ Create Credentials** and select **Service Account**.
7. Provide a name and click **Create and Continue**. Skip optional steps and click **Done**.

### Step B: Generate the Key File
1. Under the **Service Accounts** list, click on your newly created service account email.
2. Go to the **Keys** tab.
3. Click **Add Key** > **Create New Key**.
4. Select **JSON** format and click **Create**.
5. Save the downloaded file to your local computer. Rename it to `credentials.json`.
6. Copy this `credentials.json` file directly into your project's workspace folder (or the `backend/` folder).

### Step C: Share Your Google Sheet
1. Open your live Google Sheet: `https://docs.google.com/spreadsheets/d/1fgcwML6McBpsoHtsoXDfrARhMmaObOdGwTdYJ7kKf8c/`
2. Click the **Share** button in the top-right corner.
3. Open your `credentials.json` file, find the `"client_email"` key (e.g., `your-service-account@gserviceaccount.com`), and copy the email address.
4. Share the Google Sheet with that service account email, making sure its role is set to **Editor**. Uncheck "Notify people" and click **Share**.

---

## 2. Running the App Locally

Ensure Python 3.11+ is installed.

1. Open PowerShell / Command Prompt and navigate to the project directory:
   ```bash
   cd "C:\Users\Hp\OneDrive\Desktop\Distribution Business App"
   ```
2. Activate the virtual environment:
   * **Windows PowerShell**:
     ```powershell
     .venv\Scripts\Activate.ps1
     ```
   * **Windows CMD**:
     ```cmd
     .venv\Scripts\activate.bat
     ```
3. Start the FastAPI backend server:
   ```bash
   uvicorn backend.main:app --reload
   ```
4. Access the web app in your browser at: `http://127.0.0.1:8000`

> [!NOTE]
> If `credentials.json` is present, the app will sync with your live Google Sheet. If missing, it will automatically fall back to reading and writing the local Excel spreadsheet located in your Downloads folder: `C:\Users\Hp\Downloads\Distribution Business Tracker Sheet.xlsx`.

---

## 3. Deploying Live to the Internet (Free Web Hosting)

To launch the web app live on the internet so that anyone (partners, drivers, customers) can access it, you can host it for free on **Render.com**.

### Step A: Push to GitHub
1. Create a new private or public repository on GitHub.
2. Initialize git in your project directory and push your code:
   ```bash
   git init
   git add .
   # Note: Do NOT commit credentials.json to GitHub for security reasons
   echo "credentials.json" >> .gitignore
   echo ".venv/" >> .gitignore
   echo "__pycache__/" >> .gitignore
   git commit -m "Initial commit"
   git branch -M main
   git remote add origin <your-github-repo-url>
   git push -u origin main
   ```

### Step B: Create a Web Service on Render
1. Sign up for a free account at [Render.com](https://render.com/).
2. Click **New +** > **Web Service**.
3. Connect your GitHub account and select your repository.
4. Set the following configuration parameters:
   - **Name**: `balochistan-distribution-hub` (or any name you choose)
   - **Runtime**: `Python` (or select `Docker` to deploy using the containerized `Dockerfile`)
   - **Build Command**: `pip install -r backend/requirements.txt` (or if using Docker, Render builds it automatically)
   - **Start Command**: `uvicorn backend.main:app --host 0.0.0.0 --port $PORT`

### Step C: Configure Cloud Environment Variables (Secure)
To connect the live cloud instance to your Google Sheet without uploading your private keys to GitHub, add your credentials as an environment variable in Render:
1. In the Render service dashboard, click on the **Environment** tab.
2. Click **Add Environment Variable**.
3. Define the key: `GOOGLE_CREDENTIALS_JSON`.
4. Open your `credentials.json` file, copy the *entire raw JSON string contents*, and paste it as the Value.
5. Click **Save Changes**.

Render will automatically deploy your application and provide a public URL (e.g. `https://balochistan-distribution-hub.onrender.com`) that anyone can access securely!

# RIVANI ARTIST CONNECT - DEPLOYMENT & PORTAL GUIDE

This guide details your configured backend IDs, versioned folder structure, security setup, and web app deployment for **Rivani Artist Connect (Rivani Artist Enrollment Portal)**.

---

## 1. Configured Storage & Database IDs

Your `Code.gs` has been configured with your exact Google Drive Folder & Google Spreadsheet IDs:

* **Google Drive Master Folder**:
  - **ID**: `16NDjg-zd226QJerO_v4v1P76xG1cnnG_`
  - **URL**: `https://drive.google.com/drive/u/2/folders/16NDjg-zd226QJerO_v4v1P76xG1cnnG_`
* **Google Sheet Master Log**:
  - **ID**: `1nM5k1CrdcSxh27CP-Qf8RxtqY-JfW2s7ReSGBK_CckY`
  - **URL**: `https://docs.google.com/spreadsheets/d/1nM5k1CrdcSxh27CP-Qf8RxtqY-JfW2s7ReSGBK_CckY/edit`

---

## 2. Versioned Folder Naming Format

Every incoming submission or profile update creates a uniquely timestamped, versioned sub-folder in your Drive:

```
Aarav_Sharma-20260812-2200-Ver.1
Aarav_Sharma-20260812-2215-Ver.2
```

Inside this folder, uploaded files are automatically saved with clean names:
* `Artwork1_cosmic_rasa.jpg`
* `Artwork2_monsoon_twilight.jpg`
* `CV_Aarav_Sharma.pdf`
* `Headshot_Aarav_Sharma.jpg`
* `BulkArchive_Aarav_Sharma.zip`

---

## 3. Data Privacy & Security Configuration

> [!IMPORTANT]
> **Your Google Drive Folder & Google Sheet should remain 100% PRIVATE.**
> - Keep sharing settings for both your Drive Folder and Google Sheet set to **"Restricted / Only You"**.
> - Do **NOT** make them public.
> - **How it works securely**: When you deploy the Google Apps Script set to **"Execute as: Me"**, the script runs under your account privileges. When applicants submit from `index.html`, the script writes data to your private Sheet and saves files to your private Drive. **Applicants CANNOT read, view, or access your Drive or Sheet.**

---

## 4. Final Deployment Steps

1. Go to [script.google.com](https://script.google.com) and open your project.
2. Copy the entire code from [Code.gs](file:///Users/Y/Desktop/FINEDER%202/Code.gs) and paste it into the script editor.
3. Save the project (`Cmd + S` or `Ctrl + S`).
4. Click **Deploy** -> **New deployment** (or **Manage deployments** -> edit to create a new version):
   * **Description**: `Rivani Artist Connect Production Web App`
   * **Execute as**: `Me` *(Runs script with your private account permissions)*
   * **Who has access**: `Anyone` *(Allows applicants to submit without logging into Google)*
5. Click **Deploy**, authorize permissions when prompted by Google, and copy the resulting **Web App URL** (ends in `/exec`).
6. Open [index.html](file:///Users/Y/Desktop/FINEDER%202/index.html) and verify your Web App URL is set:
   ```javascript
   const APPS_SCRIPT_URL = "https://script.google.com/macros/s/.../exec";
   ```
7. Save `index.html`. Your portal is ready to accept live artist registrations!


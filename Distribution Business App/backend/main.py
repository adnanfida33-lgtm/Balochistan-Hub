import os
import shutil
import requests
from datetime import datetime
from typing import Dict, Any, List, Optional
from fastapi import FastAPI, HTTPException, BackgroundTasks
from fastapi.middleware.cors import CORSMiddleware
from fastapi.staticfiles import StaticFiles
from pydantic import BaseModel
import pandas as pd
import openpyxl
from google.oauth2 import service_account
import gspread
import pytz

app = FastAPI(title="Balochistan Distribution Business Operational Hub")

# Enable CORS for local development and web accessibility
app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

@app.on_event("startup")
def startup_event():
    """Initializes the database by verifying and writing missing column headers."""
    # 1. Local Excel check
    if os.path.exists(LOCAL_EXCEL_PATH):
        try:
            wb = openpyxl.load_workbook(LOCAL_EXCEL_PATH)
            ws = wb["Shipment_Tracker"]
            if ws.cell(row=1, column=9).value != "Delivery_Timestamp":
                ws.cell(row=1, column=9, value="Delivery_Timestamp")
                wb.save(LOCAL_EXCEL_PATH)
                print("Verified and added 'Delivery_Timestamp' header to local Excel.")
            wb.close()
        except Exception as e:
            print(f"Startup warning: could not verify local Excel header: {e}")
            
    # 2. Google Sheets check
    client = get_sheets_client()
    if client:
        try:
            sh_obj = client.open_by_key(GOOGLE_SHEET_ID)
            ws = sh_obj.worksheet("Shipment_Tracker")
            # Read first row values to check length and value
            row_1 = ws.row_values(1)
            if len(row_1) < 9 or row_1[8] != "Delivery_Timestamp":
                ws.update_cell(1, 9, "Delivery_Timestamp")
                print("Verified and added 'Delivery_Timestamp' header to Google Sheets.")
        except Exception as e:
            print(f"Startup warning: could not verify Google Sheets header: {e}")

# Configuration constants
GOOGLE_SHEET_ID = "1fgcwML6McBpsoHtsoXDfrARhMmaObOdGwTdYJ7kKf8c"
CREDENTIALS_FILE = "credentials.json"
LOCAL_EXCEL_PATH = r"C:\Users\Hp\Downloads\Distribution Business Tracker Sheet.xlsx"
LOCAL_BACKUP_PATH = LOCAL_EXCEL_PATH + ".bak"


class TransactionEntry(BaseModel):
    type: str  # "procurement", "sale", "shipment"
    data: Dict[str, Any]


class ShipmentStatusUpdate(BaseModel):
    unique_id: str
    shipment_status: str
    status: bool


def get_sheets_client() -> Optional[gspread.Client]:
    """Attempts to authenticate and return a Google Sheets client."""
    # 1. Try loading from GOOGLE_CREDENTIALS_JSON environment variable string (preferred for cloud hosting)
    env_creds = os.getenv("GOOGLE_CREDENTIALS_JSON")
    if env_creds:
        try:
            import json
            scopes = [
                'https://www.googleapis.com/auth/spreadsheets',
                'https://www.googleapis.com/auth/drive'
            ]
            creds_info = json.loads(env_creds)
            creds = service_account.Credentials.from_service_account_info(creds_info, scopes=scopes)
            client = gspread.authorize(creds)
            print("SUCCESS: Google Sheets Client Authorized via GOOGLE_CREDENTIALS_JSON env variable.")
            return client
        except Exception as e:
            print(f"WARNING: Google Sheets auth from GOOGLE_CREDENTIALS_JSON env variable failed: {e}")

    # 2. Try loading from credentials.json file path
    creds_path = CREDENTIALS_FILE
    if not os.path.exists(creds_path):
        creds_path = os.path.join(os.path.dirname(__file__), CREDENTIALS_FILE)
    
    if not os.path.exists(creds_path):
        print(f"WARNING: {CREDENTIALS_FILE} not found. Running in Local Excel Fallback Mode.")
        return None
    
    try:
        scopes = [
            'https://www.googleapis.com/auth/spreadsheets',
            'https://www.googleapis.com/auth/drive'
        ]
        creds = service_account.Credentials.from_service_account_file(creds_path, scopes=scopes)
        client = gspread.authorize(creds)
        print("SUCCESS: Google Sheets Client Authorized successfully from file.")
        return client
    except Exception as e:
        print(f"WARNING: Google Sheets authentication from file failed: {e}. Running in Local Excel Fallback Mode.")
        return None


def backup_local_file():
    """Creates a backup copy of the local Excel file."""
    if os.path.exists(LOCAL_EXCEL_PATH):
        try:
            shutil.copy2(LOCAL_EXCEL_PATH, LOCAL_BACKUP_PATH)
            print(f"Created local spreadsheet backup at: {LOCAL_BACKUP_PATH}")
        except Exception as e:
            print(f"Failed to create backup: {e}")


def read_data_google(client: gspread.Client) -> Dict[str, List[Dict[str, Any]]]:
    """Reads all spreadsheets sheets from Google Sheets."""
    try:
        sh_obj = client.open_by_key(GOOGLE_SHEET_ID)
        
        # Helper to read sheet and filter empty rows
        def get_sheet_records(sheet_name: str) -> List[Dict[str, Any]]:
            ws = sh_obj.worksheet(sheet_name)
            all_vals = ws.get_all_values()
            if not all_vals:
                return []
            
            headers = all_vals[0]
            records = []
            for row in all_vals[1:]:
                # If row is shorter than headers, pad it
                if len(row) < len(headers):
                    row = row + [""] * (len(headers) - len(row))
                
                # Zip headers with values
                rec = dict(zip(headers, row[:len(headers)]))
                
                # Row is active if it has a valid non-empty Unique_ID
                if rec.get("Unique_ID") and rec["Unique_ID"].strip():
                    records.append(rec)
            return records

        return {
            "products": get_sheet_records("Products_Catalog"),
            "inventory": get_sheet_records("Inventory_Log"),
            "sales": get_sheet_records("Sales_Log"),
            "shipments": get_sheet_records("Shipment_Tracker")
        }
    except Exception as e:
        print(f"Error reading from Google Sheets: {e}. Retrying with local excel...")
        raise e


def read_data_local() -> Dict[str, List[Dict[str, Any]]]:
    """Reads spreadsheets sheets from the local Excel file."""
    if not os.path.exists(LOCAL_EXCEL_PATH):
        raise FileNotFoundError(f"Local excel file not found at: {LOCAL_EXCEL_PATH}")
    
    # Use context manager to guarantee the file handle is closed immediately
    with pd.ExcelFile(LOCAL_EXCEL_PATH) as xls:
        def get_excel_records(sheet_name: str) -> List[Dict[str, Any]]:
            if sheet_name not in xls.sheet_names:
                return []
            
            # Read from the active ExcelFile handle
            df = pd.read_excel(xls, sheet_name=sheet_name)
            # Drop columns with Unnamed headers or empty
            df = df.loc[:, ~df.columns.str.contains('^Unnamed')]
            # Filter rows with non-null Unique_ID
            df_active = df.dropna(subset=["Unique_ID"])
            
            # Convert values to strings/appropriate types for frontend
            records = []
            for _, row in df_active.iterrows():
                rec = {}
                for col in df_active.columns:
                    val = row[col]
                    # Convert timestamps to string format
                    if isinstance(val, (datetime, pd.Timestamp)):
                        if col == "Delivery_Timestamp":
                            rec[col] = val.strftime("%Y-%m-%d %H:%M:%S")
                        else:
                            rec[col] = val.strftime("%Y-%m-%d")
                    elif pd.isna(val):
                        rec[col] = ""
                    else:
                        rec[col] = str(val)
                records.append(rec)
            return records

        return {
            "products": get_excel_records("Products_Catalog"),
            "inventory": get_excel_records("Inventory_Log"),
            "sales": get_excel_records("Sales_Log"),
            "shipments": get_excel_records("Shipment_Tracker")
        }


def emulate_formulas(data: Dict[str, List[Dict[str, Any]]]) -> Dict[str, Any]:
    """
    Computes all formula-derived fields (like stock balances, net profit, COGS, total costs)
    in Python memory to return complete, computed objects to the frontend.
    """
    # 1. Product mapping for easy metadata fetch
    prod_map = {p["Unique_ID"]: p for p in data["products"]}

    # Convert numeric fields in inventory
    for inv in data["inventory"]:
        inv["Purchase_Qty"] = float(inv.get("Purchase_Qty") or 0)
        inv["Unit_Cost"] = float(inv.get("Unit_Cost") or 0)
        inv["Total_Cost"] = inv["Purchase_Qty"] * inv["Unit_Cost"]
        
        # Add item details from product catalog reference
        ref_id = inv.get("Product_Ref")
        if ref_id in prod_map:
            inv["Item_Name"] = prod_map[ref_id]["Item_Name"]
            inv["Category"] = prod_map[ref_id]["Category"]
            inv["Unit_Type"] = prod_map[ref_id]["Unit_Type"]
        else:
            inv["Item_Name"] = "Unknown"
            inv["Category"] = "Unknown"
            inv["Unit_Type"] = "Units"

    # Convert numeric fields in sales
    for sale in data["sales"]:
        sale["Selling_Qty"] = float(sale.get("Selling_Qty") or 0)
        sale["Selling_Price"] = float(sale.get("Selling_Price") or 0)
        sale["Revenue"] = sale["Selling_Qty"] * sale["Selling_Price"]

        # COGS logic: Find first Unit_Cost of this product in Inventory
        ref_id = sale.get("Product_Ref")
        unit_cost = 0.0
        for inv in data["inventory"]:
            if inv.get("Product_Ref") == ref_id:
                unit_cost = float(inv.get("Unit_Cost") or 0)
                break
        
        sale["COGS_Ref"] = unit_cost
        sale["Net_Profit"] = sale["Revenue"] - (sale["Selling_Qty"] * unit_cost)
        
        # Add item details
        if ref_id in prod_map:
            sale["Item_Name"] = prod_map[ref_id]["Item_Name"]
            sale["Category"] = prod_map[ref_id]["Category"]
        else:
            sale["Item_Name"] = "Unknown"
            sale["Category"] = "Unknown"

    # Compute Stock balances for inventory rows (Purchase_Qty - sum(Sales_Qty))
    sales_by_prod = {}
    for sale in data["sales"]:
        ref_id = sale.get("Product_Ref")
        sales_by_prod[ref_id] = sales_by_prod.get(ref_id, 0.0) + sale["Selling_Qty"]

    for inv in data["inventory"]:
        ref_id = inv.get("Product_Ref")
        sold_qty = sales_by_prod.get(ref_id, 0.0)
        inv["Stock_Balance"] = max(0.0, inv["Purchase_Qty"] - sold_qty)

    # Convert numeric fields in shipments
    for shp in data["shipments"]:
        shp["Quantity"] = float(shp.get("Quantity") or 0)
        shp["Transport_Cost"] = float(shp.get("Transport_Cost") or 0)
        # Convert Status to boolean
        status_val = shp.get("Status")
        shp["Status"] = str(status_val).upper() == "TRUE" or status_val is True
        # Ensure Delivery_Timestamp is in the dict
        shp["Delivery_Timestamp"] = shp.get("Delivery_Timestamp") or ""
        
        # Add item details
        ref_id = shp.get("Product_Ref")
        if ref_id in prod_map:
            shp["Item_Name"] = prod_map[ref_id]["Item_Name"]
        else:
            shp["Item_Name"] = "Unknown"

    # Compile Dashboard analytics
    total_revenue = sum(s["Revenue"] for s in data["sales"])
    total_cogs = sum(s["Selling_Qty"] * s["COGS_Ref"] for s in data["sales"])
    total_net_profit = sum(s["Net_Profit"] for s in data["sales"])
    total_procurement_cost = sum(inv["Total_Cost"] for inv in data["inventory"])

    # Stock Levels: Procured - Sold
    stock_levels = []
    for pid, prod in prod_map.items():
        procured = sum(inv["Purchase_Qty"] for inv in data["inventory"] if inv["Product_Ref"] == pid)
        sold = sum(sale["Selling_Qty"] for sale in data["sales"] if sale["Product_Ref"] == pid)
        balance = max(0.0, procured - sold)
        stock_levels.append({
            "Product_Ref": pid,
            "Item_Name": prod["Item_Name"],
            "Category": prod["Category"],
            "Unit_Type": prod["Unit_Type"],
            "Total_Procured": procured,
            "Total_Sold": sold,
            "Stock_Balance": balance
        })

    # Shipment summary counts
    shipment_stats = {"Pending": 0, "In Transit": 0, "Delivered": 0}
    for shp in data["shipments"]:
        status = shp.get("Shipment_Status", "Pending")
        if status in shipment_stats:
            shipment_stats[status] += 1
        else:
            shipment_stats["Pending"] += 1

    dashboard = {
        "total_revenue": total_revenue,
        "total_cogs": total_cogs,
        "total_net_profit": total_net_profit,
        "total_procurement_cost": total_procurement_cost,
        "stock_levels": stock_levels,
        "shipment_stats": shipment_stats,
        "recent_sales": data["sales"][:10]  # Get last 10 sales
    }

    return {
        "products": data["products"],
        "inventory": data["inventory"],
        "sales": data["sales"],
        "shipments": data["shipments"],
        "dashboard": dashboard
    }


def read_data_webapp(webapp_url: str) -> Dict[str, List[Dict[str, Any]]]:
    """Reads spreadsheet sheets from the Google Apps Script Web App API."""
    resp = requests.get(webapp_url, timeout=10)
    if resp.status_code != 200:
        raise Exception(f"Google Apps Script Web App returned status {resp.status_code}")
    return resp.json()


def write_entry_webapp(webapp_url: str, entry: TransactionEntry) -> Dict[str, Any]:
    """Appends a row using the Google Apps Script Web App API."""
    raw_data = read_data_webapp(webapp_url)
    sheet_name = ""
    next_id = ""
    row_data = {}
    
    if entry.type == "procurement":
        sheet_name = "Inventory_Log"
        next_id = generate_next_id(raw_data["inventory"], "2026-")
        row_data = {
            "Unique_ID": next_id,
            "Product_Ref": entry.data["product_ref"],
            "Source_District": entry.data.get("source_district", "Panjgur"),
            "Purchase_Qty": float(entry.data["purchase_qty"]),
            "Unit_Cost": float(entry.data["unit_cost"]),
            "Total_Cost": "",
            "Date_Received": entry.data.get("date_received", datetime.now().strftime("%Y-%m-%d")),
            "Stock_Balance": ""
        }
    elif entry.type == "sale":
        sheet_name = "Sales_Log"
        next_id = generate_next_id(raw_data["sales"], "SAL-")
        row_data = {
            "Unique_ID": next_id,
            "Product_Ref": entry.data["product_ref"],
            "Selling_Qty": float(entry.data["selling_qty"]),
            "Selling_Price": float(entry.data["selling_price"]),
            "Revenue": "",
            "COGS_Ref": "",
            "Net_Profit": "",
            "Date_Sold": entry.data.get("date_sold", datetime.now().strftime("%Y-%m-%d")),
            "Customer_Name": entry.data.get("customer_name", "Walk-in Customer")
        }
    elif entry.type == "shipment":
        sheet_name = "Shipment_Tracker"
        next_id = generate_next_id(raw_data["shipments"], "SHP-")
        row_data = {
            "Unique_ID": next_id,
            "Date": entry.data.get("date", datetime.now().strftime("%Y-%m-%d")),
            "Product_Ref": entry.data["product_ref"],
            "Quantity": float(entry.data["quantity"]),
            "Shipment_Status": entry.data.get("shipment_status", "Pending"),
            "Transport_Cost": float(entry.data.get("transport_cost", 0)),
            "Driver_Name": entry.data.get("driver_name", "Unassigned"),
            "Status": False,
            "Delivery_Timestamp": ""
        }
    else:
        raise HTTPException(status_code=400, detail="Invalid entry type")

    payload = {
        "action": "append",
        "sheet_name": sheet_name,
        "row_data": row_data
    }
    
    resp = requests.post(webapp_url, json=payload, timeout=10)
    if resp.status_code != 200 or resp.json().get("status") != "success":
        raise Exception(f"Web App append failed: {resp.text}")
        
    return {"status": "success", "id": next_id, "row_idx": resp.json().get("row_idx")}


def update_shipment_webapp(webapp_url: str, update: ShipmentStatusUpdate) -> Dict[str, Any]:
    """Updates shipment status using the Google Apps Script Web App API."""
    payload = {
        "action": "update_shipment_status",
        "sheet_name": "Shipment_Tracker",
        "unique_id": update.unique_id,
        "shipment_status": update.shipment_status,
        "completed_status": True if update.shipment_status == "Delivered" else False
    }
    
    resp = requests.post(webapp_url, json=payload, timeout=10)
    if resp.status_code != 200 or resp.json().get("status") != "success":
        raise Exception(f"Web App update failed: {resp.text}")
        
    return {"status": "success", "unique_id": update.unique_id, "row_idx": resp.json().get("row_idx")}


@app.get("/api/data")
def get_dashboard_data():
    """Returns the synced database logs and calculated dashboard metrics."""
    webapp_url = os.getenv("GOOGLE_SHEET_WEBAPP_URL")
    if webapp_url:
        try:
            raw_data = read_data_webapp(webapp_url)
            return emulate_formulas(raw_data)
        except Exception as e:
            print(f"Google Apps Script Web App read error: {e}. Falling back...")

    client = get_sheets_client()
    if client:
        try:
            raw_data = read_data_google(client)
            return emulate_formulas(raw_data)
        except Exception as e:
            print(f"Google sheet read error: {e}. Falling back to local data.")
    
    # Fallback to local
    try:
        raw_data = read_data_local()
        return emulate_formulas(raw_data)
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"Database reading failed: {str(e)}")


def generate_next_id(records: List[Dict[str, Any]], prefix: str) -> str:
    """Generates the next unique sequential ID based on existing records."""
    max_num = 0
    for r in records:
        uid = r.get("Unique_ID", "")
        if uid.startswith(prefix):
            try:
                num_part = uid[len(prefix):]
                # Filter non-numeric signs
                num_part = "".join(c for c in num_part if c.isdigit())
                if num_part:
                    val = int(num_part)
                    if val > max_num:
                        max_num = val
            except ValueError:
                pass
    return f"{prefix}{str(max_num + 1).zfill(3)}"


@app.post("/api/entry")
def create_entry(entry: TransactionEntry):
    """Appends a new procurement, sale, or shipment transaction row."""
    webapp_url = os.getenv("GOOGLE_SHEET_WEBAPP_URL")
    if webapp_url:
        try:
            return write_entry_webapp(webapp_url, entry)
        except Exception as e:
            print(f"Google Apps Script Web App write failed: {e}. Falling back...")

    client = get_sheets_client()
    if client:
        try:
            return write_entry_google(client, entry)
        except Exception as e:
            print(f"Google sheet write failed: {e}. Falling back to local write...")
            
    try:
        return write_entry_local(entry)
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"Writing data failed: {str(e)}")


def write_entry_google(client: gspread.Client, entry: TransactionEntry) -> Dict[str, Any]:
    """Appends a transaction row directly into the Google Sheet."""
    sh_obj = client.open_by_key(GOOGLE_SHEET_ID)
    
    if entry.type == "procurement":
        ws = sh_obj.worksheet("Inventory_Log")
        raw_data = read_data_google(client)
        next_id = generate_next_id(raw_data["inventory"], "2026-") # Matches 2026-008 structure
        
        # Columns: ['Unique_ID', 'Product_Ref', 'Source_District', 'Purchase_Qty', 'Unit_Cost', 'Total_Cost', 'Date_Received', 'Stock_Balance']
        # We write empty strings "" for Col F (Total_Cost) and Col H (Stock_Balance) to let ArrayFormulas calculate
        row_data = [
            next_id,
            entry.data["product_ref"],
            entry.data.get("source_district", "Panjgur"),
            float(entry.data["purchase_qty"]),
            float(entry.data["unit_cost"]),
            "",  # Total_Cost ArrayFormula target
            entry.data.get("date_received", datetime.now().strftime("%Y-%m-%d")),
            ""   # Stock_Balance ArrayFormula target
        ]
        
    elif entry.type == "sale":
        ws = sh_obj.worksheet("Sales_Log")
        raw_data = read_data_google(client)
        next_id = generate_next_id(raw_data["sales"], "SAL-")
        
        # Columns: ['Unique_ID', 'Product_Ref', 'Selling_Qty', 'Selling_Price', 'Revenue', 'COGS_Ref', 'Net_Profit', 'Date_Sold', 'Customer_Name']
        # Leave Col E (Revenue), Col F (COGS_Ref), and Col G (Net_Profit) empty for ArrayFormula
        row_data = [
            next_id,
            entry.data["product_ref"],
            float(entry.data["selling_qty"]),
            float(entry.data["selling_price"]),
            "",  # Revenue ArrayFormula
            "",  # COGS ArrayFormula
            "",  # Net_Profit ArrayFormula
            entry.data.get("date_sold", datetime.now().strftime("%Y-%m-%d")),
            entry.data.get("customer_name", "Walk-in Customer")
        ]
        
    elif entry.type == "shipment":
        ws = sh_obj.worksheet("Shipment_Tracker")
        raw_data = read_data_google(client)
        next_id = generate_next_id(raw_data["shipments"], "SHP-")
        
        # Columns: ['Unique_ID', 'Date', 'Product_Ref', 'Quantity', 'Shipment_Status', 'Transport_Cost', 'Driver_Name', 'Status', 'Delivery_Timestamp']
        # Status is boolean (False initial)
        row_data = [
            next_id,
            entry.data.get("date", datetime.now().strftime("%Y-%m-%d")),
            entry.data["product_ref"],
            float(entry.data["quantity"]),
            entry.data.get("shipment_status", "Pending"),
            float(entry.data.get("transport_cost", 0)),
            entry.data.get("driver_name", "Unassigned"),
            False,  # Completion status (FALSE)
            ""      # Delivery_Timestamp
        ]
    else:
        raise HTTPException(status_code=400, detail="Invalid entry type")

    # Find the first row where Column A (Unique_ID) is empty
    col_a_vals = ws.col_values(1)
    next_row_idx = len(col_a_vals) + 1
    
    # Update spreadsheet
    range_label = f"A{next_row_idx}"
    ws.update(range_label, [row_data])
    return {"status": "success", "id": next_id, "row_idx": next_row_idx}


def write_entry_local(entry: TransactionEntry) -> Dict[str, Any]:
    """Appends a transaction row to the local Excel sheet (with Excel formula strings)."""
    backup_local_file()
    wb = openpyxl.load_workbook(LOCAL_EXCEL_PATH)
    
    if entry.type == "procurement":
        ws = wb["Inventory_Log"]
        raw_data = read_data_local()
        next_id = generate_next_id(raw_data["inventory"], "2026-")
        
        # Find first empty row (looking at Column A)
        row_idx = 2
        while ws.cell(row=row_idx, column=1).value is not None:
            row_idx += 1
            
        # Write values
        ws.cell(row=row_idx, column=1, value=next_id)
        ws.cell(row=row_idx, column=2, value=entry.data["product_ref"])
        ws.cell(row=row_idx, column=3, value=entry.data.get("source_district", "Panjgur"))
        ws.cell(row=row_idx, column=4, value=float(entry.data["purchase_qty"]))
        ws.cell(row=row_idx, column=5, value=float(entry.data["unit_cost"]))
        # Excel Formula: Total_Cost = Qty * UnitCost
        ws.cell(row=row_idx, column=6, value=f"=D{row_idx}*E{row_idx}")
        ws.cell(row=row_idx, column=7, value=entry.data.get("date_received", datetime.now().strftime("%Y-%m-%d")))
        # Excel Formula: Stock_Balance = Qty - sum(Sales)
        ws.cell(row=row_idx, column=8, value=f"=D{row_idx}-SUMIF(Sales_Log!B:B, B{row_idx}, Sales_Log!C:C)")
        
    elif entry.type == "sale":
        ws = wb["Sales_Log"]
        raw_data = read_data_local()
        next_id = generate_next_id(raw_data["sales"], "SAL-")
        
        row_idx = 2
        while ws.cell(row=row_idx, column=1).value is not None:
            row_idx += 1
            
        ws.cell(row=row_idx, column=1, value=next_id)
        ws.cell(row=row_idx, column=2, value=entry.data["product_ref"])
        ws.cell(row=row_idx, column=3, value=float(entry.data["selling_qty"]))
        ws.cell(row=row_idx, column=4, value=float(entry.data["selling_price"]))
        # Excel Formula: Revenue = Qty * SellingPrice
        ws.cell(row=row_idx, column=5, value=f"=C{row_idx}*D{row_idx}")
        # Excel Formula: COGS_Ref = XLOOKUP(Product_Ref, Inventory_Log!B:B, Inventory_Log!E:E, 0)
        ws.cell(row=row_idx, column=6, value=f"=XLOOKUP(B{row_idx}, Inventory_Log!B:B, Inventory_Log!E:E, 0)")
        # Excel Formula: Net_Profit = Revenue - (Qty * COGS)
        ws.cell(row=row_idx, column=7, value=f"=E{row_idx}-(C{row_idx}*F{row_idx})")
        ws.cell(row=row_idx, column=8, value=entry.data.get("date_sold", datetime.now().strftime("%Y-%m-%d")))
        ws.cell(row=row_idx, column=9, value=entry.data.get("customer_name", "Walk-in Customer"))
        
    elif entry.type == "shipment":
        ws = wb["Shipment_Tracker"]
        raw_data = read_data_local()
        next_id = generate_next_id(raw_data["shipments"], "SHP-")
        
        row_idx = 2
        while ws.cell(row=row_idx, column=1).value is not None:
            row_idx += 1
            
        ws.cell(row=row_idx, column=1, value=next_id)
        ws.cell(row=row_idx, column=2, value=entry.data.get("date", datetime.now().strftime("%Y-%m-%d")))
        ws.cell(row=row_idx, column=3, value=entry.data["product_ref"])
        ws.cell(row=row_idx, column=4, value=float(entry.data["quantity"]))
        ws.cell(row=row_idx, column=5, value=entry.data.get("shipment_status", "Pending"))
        ws.cell(row=row_idx, column=6, value=float(entry.data.get("transport_cost", 0)))
        ws.cell(row=row_idx, column=7, value=entry.data.get("driver_name", "Unassigned"))
        ws.cell(row=row_idx, column=8, value=False)
        ws.cell(row=row_idx, column=9, value="")
    else:
         raise HTTPException(status_code=400, detail="Invalid entry type")
        
    wb.save(LOCAL_EXCEL_PATH)
    wb.close()
    return {"status": "success", "id": next_id, "row_idx": row_idx}


@app.post("/api/shipment/status")
def update_shipment_status(update: ShipmentStatusUpdate):
    """Updates shipment status and completion toggle in the spreadsheet."""
    if update.shipment_status == "Delivered":
        update.status = True
        
    webapp_url = os.getenv("GOOGLE_SHEET_WEBAPP_URL")
    if webapp_url:
        try:
            return update_shipment_webapp(webapp_url, update)
        except Exception as e:
            print(f"Google Apps Script Web App update failed: {e}. Falling back...")

    client = get_sheets_client()
    if client:
        try:
            return update_shipment_google(client, update)
        except Exception as e:
            print(f"Google sheet update shipment failed: {e}. Falling back to local...")
            
    try:
        return update_shipment_local(update)
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"Updating shipment status failed: {str(e)}")


def update_shipment_google(client: gspread.Client, update: ShipmentStatusUpdate) -> Dict[str, Any]:
    """Updates shipment status and completion inside Google Sheets."""
    sh_obj = client.open_by_key(GOOGLE_SHEET_ID)
    ws = sh_obj.worksheet("Shipment_Tracker")
    
    # Read Unique_ID column to find matching row
    uids = ws.col_values(1)
    
    row_idx = -1
    for i, val in enumerate(uids):
        if val == update.unique_id:
            row_idx = i + 1  # 1-indexed
            break
            
    if row_idx == -1:
        raise HTTPException(status_code=404, detail=f"Shipment with ID {update.unique_id} not found in Google Sheet.")
        
    # Columns in Shipment_Tracker:
    # A (1): Unique_ID, B (2): Date, C (3): Product_Ref, D (4): Quantity,
    # E (5): Shipment_Status, F (6): Transport_Cost, G (7): Driver_Name, H (8): Status, I (9): Delivery_Timestamp
    
    if update.shipment_status == "Delivered":
        update.status = True
        karachi_tz = pytz.timezone("Asia/Karachi")
        delivery_timestamp = datetime.now(karachi_tz).strftime("%Y-%m-%d %H:%M:%S")
    else:
        delivery_timestamp = ""

    ws.update_cell(row_idx, 5, update.shipment_status)
    ws.update_cell(row_idx, 8, update.status)
    ws.update_cell(row_idx, 9, delivery_timestamp)
    
    return {"status": "success", "unique_id": update.unique_id, "row_idx": row_idx}


def update_shipment_local(update: ShipmentStatusUpdate) -> Dict[str, Any]:
    """Updates shipment status and completion inside the local Excel sheet."""
    backup_local_file()
    wb = openpyxl.load_workbook(LOCAL_EXCEL_PATH)
    ws = wb["Shipment_Tracker"]
    
    row_idx = 2
    found = False
    while ws.cell(row=row_idx, column=1).value is not None:
        if str(ws.cell(row=row_idx, column=1).value) == update.unique_id:
            found = True
            break
        row_idx += 1
        
    if not found:
         raise HTTPException(status_code=404, detail=f"Shipment with ID {update.unique_id} not found in local Excel.")
         
    if update.shipment_status == "Delivered":
        update.status = True
        karachi_tz = pytz.timezone("Asia/Karachi")
        delivery_timestamp = datetime.now(karachi_tz).strftime("%Y-%m-%d %H:%M:%S")
    else:
        delivery_timestamp = ""

    ws.cell(row=row_idx, column=5, value=update.shipment_status)
    ws.cell(row=row_idx, column=8, value=update.status)
    ws.cell(row=row_idx, column=9, value=delivery_timestamp)
    
    wb.save(LOCAL_EXCEL_PATH)
    wb.close()
    return {"status": "success", "unique_id": update.unique_id, "row_idx": row_idx}


# Serve static files from the frontend folder
frontend_dir = os.path.join(os.path.dirname(os.path.dirname(__file__)), "frontend")
if os.path.exists(frontend_dir):
    app.mount("/", StaticFiles(directory=frontend_dir, html=True), name="frontend")
else:
    local_frontend = "frontend"
    if os.path.exists(local_frontend):
        app.mount("/", StaticFiles(directory=local_frontend, html=True), name="frontend")

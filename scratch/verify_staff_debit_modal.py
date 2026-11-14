import os
import sys
import time
from playwright.sync_api import sync_playwright

def test_staff_modal():
    with sync_playwright() as p:
        browser = p.chromium.launch(channel="msedge", headless=True)
        context = browser.new_context(viewport={'width': 1400, 'height': 900})
        page = context.new_page()

        # 1. Login as staff rameez
        print("Navigating to login...")
        page.goto("http://localhost:5174/login")
        page.wait_for_load_state("networkidle")
        page.fill("input[name='username'], input[type='text']", "rameez")
        page.fill("input[name='password'], input[type='password']", "password123")
        page.click("button[type='submit']")
        page.wait_for_load_state("networkidle")
        time.sleep(2)

        # 2. Navigate to cashbook ledger
        print("Navigating to cash ledger...")
        page.goto("http://localhost:5174/cashbook?tab=ledger")
        page.wait_for_load_state("networkidle")
        time.sleep(2)

        # Check button text in header
        debit_btn = page.locator("#cred-header-debit-btn")
        debit_btn_text = debit_btn.inner_text().strip()
        print(f"Header debit button text: '{debit_btn_text}'")

        page.screenshot(path=r"C:\Users\nihaa\.gemini\antigravity\brain\640e936d-fef2-4084-9176-90e97a80fb01\screen_staff_ledger_header_renamed.png")

        # 3. Click the debit (expenses) button to open modal
        debit_btn.click()
        time.sleep(1)

        # 4. Screenshot the modal
        page.screenshot(path=r"C:\Users\nihaa\.gemini\antigravity\brain\640e936d-fef2-4084-9176-90e97a80fb01\screen_staff_debit_expenses_modal.png")
        print("Screenshot saved to screen_staff_debit_expenses_modal.png")

        browser.close()

if __name__ == "__main__":
    test_staff_modal()

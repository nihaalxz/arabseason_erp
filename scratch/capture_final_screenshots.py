import time
from playwright.sync_api import sync_playwright

def capture_screenshots():
    with sync_playwright() as p:
        browser = p.chromium.launch(channel="msedge", headless=True)
        context = browser.new_context(viewport={'width': 1400, 'height': 900})
        page = context.new_page()

        # Login as staff rameez
        page.goto("http://localhost:5174/login")
        page.wait_for_load_state("networkidle")
        page.fill("input[name='username'], input[type='text']", "rameez")
        page.fill("input[name='password'], input[type='password']", "password123")
        page.click("button[type='submit']")
        page.wait_for_load_state("networkidle")
        time.sleep(2)

        # 1. Capture Ledger Page with renamed header button
        page.goto("http://localhost:5174/cashbook?tab=ledger")
        page.wait_for_load_state("networkidle")
        time.sleep(2)
        page.screenshot(path=r"C:\Users\nihaa\.gemini\antigravity\brain\640e936d-fef2-4084-9176-90e97a80fb01\screen_staff_ledger_renamed_button.png")
        print("Saved screen_staff_ledger_renamed_button.png")

        # 2. Click - debit (expenses) button
        page.locator("#cred-header-debit-btn").click()
        time.sleep(1)

        # Capture Modal
        page.screenshot(path=r"C:\Users\nihaa\.gemini\antigravity\brain\640e936d-fef2-4084-9176-90e97a80fb01\screen_staff_debit_modal_final.png")
        print("Saved screen_staff_debit_modal_final.png")

        browser.close()

if __name__ == "__main__":
    capture_screenshots()


import time
from playwright.sync_api import sync_playwright

def test_submission():
    with sync_playwright() as p:
        browser = p.chromium.launch(channel="msedge", headless=True)
        context = browser.new_context(viewport={'width': 1400, 'height': 900})
        page = context.new_page()

        page.on("console", lambda msg: print(f"CONSOLE: [{msg.type}] {msg.text}"))
        page.on("pageerror", lambda err: print(f"PAGEERROR: {err}"))
        page.on("response", lambda res: print(f"RESPONSE: {res.status} {res.url}") if "cashbook" in res.url else None)

        # Login as staff rameez
        page.goto("http://localhost:5174/login")
        page.wait_for_load_state("networkidle")
        page.fill("input[name='username'], input[type='text']", "rameez")
        page.fill("input[name='password'], input[type='password']", "password123")
        page.click("button[type='submit']")
        page.wait_for_load_state("networkidle")
        time.sleep(2)

        page.goto("http://localhost:5174/cashbook?tab=ledger")
        page.wait_for_load_state("networkidle")
        time.sleep(2)

        # Click - debit (expenses)
        page.locator("#cred-header-debit-btn").click()
        time.sleep(1)

        modal = page.locator(".cred-modal-shell")
        
        # Fill amount
        amount_input = modal.locator("input[placeholder*='e.g. 50']")
        amount_input.fill("15")

        # Fill remark
        remark_input = modal.locator("input[placeholder*='Fuel for Toyota Hilux']")
        remark_input.fill("Office Stationery & Pens")

        # Click submit
        submit_btn = modal.locator("button[type='submit']")
        print("Clicking submit button:", submit_btn.inner_text().strip())
        submit_btn.click()

        time.sleep(4)
        
        # Check error message in modal if any
        err = modal.locator(".error-message").all_inner_texts()
        print("Error messages in modal:", err)

        browser.close()

if __name__ == "__main__":
    test_submission()

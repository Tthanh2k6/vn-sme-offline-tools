# vn-sme-offline-tools

Nine single-page tools for Vietnamese small businesses, running in the browser with no server: VietQR cashier, receivables aging, wholesale quotes, fleet fuel and toll reconciliation, e-invoice XML checks and a few more. Data stays on your device.

*Bộ 9 công cụ chạy ngay trong trình duyệt cho hộ kinh doanh và doanh nghiệp nhỏ: tạo VietQR thu tiền, đối chiếu công nợ, báo giá sỉ, đối soát đội xe, kiểm tra hóa đơn XML. Dữ liệu nằm trên máy bạn, không gửi đi đâu.*

Status: demos and templates. Adapt the fields to your own business before relying on the numbers.

## Try it

Open https://tthanh2k6.github.io/vn-sme-offline-tools/ (GitHub Pages), or clone the repo and open `index.html` in Chrome, Edge or Firefox:

```
git clone https://github.com/Tthanh2k6/vn-sme-offline-tools.git
```

Keep the folder structure, because the pages load fonts from `assets/fonts/`.

A 41-second silent video tour is in [assets/video/gioi-thieu-720p.mp4](assets/video/gioi-thieu-720p.mp4).

<a href="https://tthanh2k6.github.io/vn-sme-offline-tools/"><img src="assets/tour.gif" alt="Screens of the debt aging, fleet reconciliation, VietQR cashier and wholesale quote tools" width="100%" /></a>

## Example: fleet reconciler

[`tools/fleet-reconciler.html`](tools/fleet-reconciler.html) loads sample data for a distribution fleet. With that sample, the summary row shows 1.820 km driven, a fuel norm of 333,0 L against 375,2 L actually filled (45,5 L over), VETC toll reconciliation of 1.767.000 đ, and a driver pay total of 5.192.771 đ after deducting excess fuel and wrong-route tolls. Import your own trip sheet with the "Nhập file excel / CSV" button.

![Fleet fuel, toll and driver pay reconciler](assets/screenshots/fleet-reconciler.png)

## How it works

- Each tool is one HTML page with vanilla JavaScript. No server, build step or account.
- The fleet reconciler and the year-end party check-in save their state in `localStorage`, so a refresh keeps your work. The VietQR cashier stores only its webhook settings; its sales list returns to the sample data on reload.
- All names, tax IDs, phone numbers and bank accounts in the sample data are placeholders (for example `0100000001`, `0900 000 000`, account `0000000000`). Enter your own details before using the QR codes.
- Three optional features use the network and stay off until you configure them: the cashier can call a Google Apps Script webhook if you paste its URL, the quote builder can load a price list from a published Google Sheets CSV link, and the cashier can show a QR image from the public `img.vietqr.io` API. Everything else works offline.

## Known gaps

- The Apps Script that would receive SePay / Casso payment notifications (`sepay_casso_telegram_sheets_webhook.gs`, named in the cashier page) is not in this repository. Without it the cashier cannot see real bank transfers. The voice alert runs only from the simulation buttons, so it does not yet protect against fake transfer screenshots.
- The party check-in badge is a decorative pattern, not a scannable QR code. Guests are checked in by typing the ticket code or with a keyboard-mode barcode scanner.
- The nail salon booking form is not connected to anything. It only shows a confirmation popup.
- The fleet reconciler rejects old `.xls` files. Save them as `.xlsx` or `.csv` first.

## Files

```
index.html              hub page
tools/<slug>.html       one file per tool
assets/fonts/           Work Sans + JetBrains Mono (SIL OFL 1.1)
assets/screenshots/     1280x800 screenshots used by the hub and this README
```

## Tools

### 1. VietQR cashier with voice alert

*VietQR động & loa thu ngân* · [`tools/vietqr-cashier.html`](tools/vietqr-cashier.html)

Builds a VietQR per order (EMVCo payload and QR matrix generated in the page), reads the amount aloud when a payment is confirmed, and keeps a reconciliation ledger.

![VietQR cashier with voice alert](assets/screenshots/vietqr-cashier.png)

### 2. B2B receivables aging and reconciliation

*Thu hồi & đối chiếu công nợ B2B* · [`tools/ar-aging.html`](tools/ar-aging.html)

Imports CSV/TSV, buckets invoices by days overdue, prints an A4 confirmation letter with a VietQR, and drafts Zalo reminders at 3 levels.

![B2B receivables aging and reconciliation](assets/screenshots/ar-aging.png)

### 3. Wholesale and corporate gift quote builder

*Báo giá sỉ & quà tặng doanh nghiệp* · [`tools/wholesale-quote.html`](tools/wholesale-quote.html)

Volume-tier discounts, VAT split between 8% and 10% lines, a deposit VietQR and a printable A4 quotation.

![Wholesale and corporate gift quote builder](assets/screenshots/wholesale-quote.png)

### 4. Clinic and academy commission and installment tracker

*Hoa hồng & trả góp phòng khám, học viện* · [`tools/clinic-commission.html`](tools/clinic-commission.html)

Computes staff commission net of lab and card fees, tracks installment payments, and prints A4 slips.

![Clinic and academy commission and installment tracker](assets/screenshots/clinic-commission.png)

### 5. Import landed cost and allocation

*Giá vốn hàng nhập khẩu* · [`tools/landed-cost.html`](tools/landed-cost.html)

Allocates freight, insurance, port fees and duties to each line item to get the landed unit cost.

![Import landed cost and allocation](assets/screenshots/landed-cost.png)

### 6. E-invoice XML and marketplace fee reconciler

*Đối soát hóa đơn XML & phí sàn TMĐT* · [`tools/tax-xml-reconciler.html`](tools/tax-xml-reconciler.html)

Reads e-invoice .xml/.zip files, removes duplicates, flags tax-ID format issues, and reconciles Shopee / TikTok Shop payouts.

![E-invoice XML and marketplace fee reconciler](assets/screenshots/tax-xml-reconciler.png)

### 7. Fleet fuel, toll and driver pay reconciler

*Đối soát đội xe* · [`tools/fleet-reconciler.html`](tools/fleet-reconciler.html)

Imports trip sheets from Excel (.xlsx) or CSV, compares fuel used against the norm, checks VETC toll charges, and computes driver pay. Screenshot above.

### 8. Year-end party check-in and lucky draw

*Check-in QR & quay số year-end party* · [`tools/yep-lucky-draw.html`](tools/yep-lucky-draw.html)

Gives each guest a ticket code and badge, checks guests in by ticket code, blocks duplicate check-ins, and runs the stage draw with `crypto.getRandomValues`.

![Year-end party check-in and lucky draw](assets/screenshots/yep-lucky-draw.png)

### 9. Nail salon booking page template

*Mẫu website tiệm nail (Mỹ / Úc)* · [`tools/nail-salon-booking.html`](tools/nail-salon-booking.html)

Landing and booking page for Vietnamese-owned nail salons abroad. Name, address, hours and currency come from URL parameters. Connect the booking form to a booking system or form service before real customers use it (see Known gaps).

![Nail salon booking page template](assets/screenshots/nail-salon-booking.png)

## Technical notes

- Plain HTML, CSS and JavaScript, with no frameworks and no third-party scripts.
- VietQR payloads follow the EMVCo / NAPAS 247 format with CRC16. The QR matrix is generated in the page, so the cashier works offline.
- The fleet reconciler reads `.xlsx` without a library: it unzips the workbook with the browser's `DecompressionStream('deflate-raw')`, then parses `sharedStrings.xml` and the sheet XML. It also accepts CSV with comma or semicolon separators, Vietnamese column names, Excel date serials and `1.234,5` style numbers. The e-invoice reconciler uses the same approach for `.zip` archives of invoice XML.
- Exports are CSV (UTF-8 with BOM so Excel shows Vietnamese correctly) or `.xls` built from HTML tables. Printable pages use `@media print` for A4.

## License

Code: MIT, see [LICENSE](LICENSE). Fonts: SIL Open Font License 1.1, see [assets/fonts/OFL.txt](assets/fonts/OFL.txt).

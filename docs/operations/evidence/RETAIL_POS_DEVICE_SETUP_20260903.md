# Retail POS device setup and unified path — 2026-09-03

## Scope and evidence

This guide identifies the equipment visible in owner-supplied photos and maps it to the single canonical HRB retail path. It does not connect to, scan, install software on, or extract data from the physical computer, scanner or printer. No business data is processed by this guide.

| Visible item | Evidence from supplied photos | Safe HRB role |
|---|---|---|
| Dell POS workstation | Dell display and a local POS workstation | Runs the normal browser-based cashier screen |
| Handheld barcode reader | USB-connected scanner form factor | Sends a barcode followed by Enter as a keyboard-wedge input to the focused HRB barcode field |
| PROPOS receipt printer | Label: `PROPOS PP9000EU`, USB and Ethernet ports visible | Prints the completed operational receipt after local driver/printer setup; it is not a barcode-reader hub |

The product page for PP9000EU describes 80 mm thermal paper, 250 mm/s printing, and USB/Ethernet variants. It lists Windows, Linux and OPOS compatibility. [1]

## One canonical sales route

> **Cashier device or phone browser -> `https://hrb.it.com/retail/pos` -> HRB authenticated sale procedure -> tenant/branch/drawer checks -> idempotent sale and inventory movement.**

There is no second HRB sales database, alternate POS route, or direct desktop-to-database path. The sales procedure locks the inventory record, verifies stock and branch scope, and uses `(tenant_id, sale_ref)` to prevent the same sale reference from deducting stock twice.

## Physical connection order

1. Plug the **barcode scanner USB connector directly into a USB port on the Dell workstation**. Do not plug it into the PP9000EU printer's cash-drawer port, Ethernet port, or power connector.
2. Open a plain text editor on the Dell and scan any non-production test barcode. A keyboard-wedge scanner should type the code and normally append Enter. If it does not, configure its suffix to **Enter** using the scanner manufacturer's setup sheet; do not guess a configuration barcode.
3. Connect the PP9000EU to the Dell by **one path only** for the first setup: USB is the simplest. If Ethernet is chosen later, assign the printer a controlled local IP on the POS network and do not expose it to the public internet.
4. Obtain the PP9000EU driver from the official ProPOS product page or the supplier. Install it on the local Dell, set 80 mm paper, choose it as the Windows printer, and print a Windows test page before connecting it to any retail software. Do not download or run a driver from an unknown QR-code or third-party mirror.
5. Only after the printer test works, open HRB in Chrome or Edge on the Dell and sign in using the individual cashier account. The owner assigns a `CASHIER_BUYER` scope bound to the actual branch and cash drawer. HRB refuses a guessed branch or default drawer.

## Using the scanner in HRB

The HRB screen has three deliberate acquisition paths.

| Method | When to use | What HRB records | Limitation |
|---|---|---|---|
| USB or Bluetooth barcode reader | Normal counter work on the Dell | `KEYBOARD_WEDGE_SCANNER` when a rapid barcode burst ends in Enter | The browser field must be active |
| Phone rear camera | Temporary counter fallback or mobile shelf work | `MOBILE_CAMERA`; only the decoded code is passed to the lookup | The browser must support camera/barcode detection and camera permission must be granted |
| Manual entry | Damaged labels or unsupported device | `MANUAL` | Operator must verify the code before sale |

The scanner component debounces the same code for 1.5 seconds and preserves a distinction between rapid reader input and manual entry. At checkout, the server rechecks product price, inventory, tenant, branch, warehouse and cashier drawer. A sale produces an operational receipt only; it does not claim to be a tax invoice or initiate a payment transfer.

## Phone versus remote desktop

The best immediate operational path is **the Dell browser for normal sales** and **a phone browser only as a controlled fallback**. A remote-desktop session should not be the normal POS route because local USB scanner, printer and phone camera redirection depend on the remote-desktop policy and can be unreliable. If remote desktop must be used during a temporary hardware outage, first prove that the scanner types into a remote text field and that the printer prints a non-business test page through the remote session. Do not record a real sale until both checks pass.

## Owner and retail separation

| Screen | Audience | Allowed purpose |
|---|---|---|
| `/command` | Platform owner only | Tenants, packages, platform operations, evidence and platform health; it contains no retail cashier shortcuts |
| `/admin/platform` | Platform owner only | Platform tenant administration; no tenant operational data unless a properly selected tenant context exists |
| `/retail` | Approved tenant retail users | Single retail entry to Pocket POS, inventory and operating controls |
| `/retail/pos` | Branch/drawer-scoped cashier or authorized owner | Barcode scan, cart, operational sale and customer display only |
| `/retail/operations` | Tenant roles by grant | Purchase, receipt, shift and accounting-matching work according to role scope |

## Required proof before production device use

- The cashier has an active user account and owner-granted branch/drawer scope.
- The Dell's scanner writes a test code and Enter in a local text field.
- The PP9000EU prints a Windows test page on 80 mm paper.
- A disposable HRB test tenant completes a test sale, a duplicate retry, and an insufficient-stock rejection.
- The owner accepts the configured branch, drawer and device label. No camera, supplier, bank or accounting connector is enabled by this procedure.

## Counters

`REAL_DATA_READS=0`

`REAL_DATA_WRITES=0`

`PHYSICAL_DEVICE_CONNECTIONS=0`

`EXTERNAL_CONNECTOR_READS=0`

## References

[1]: https://propos.com.sa/en/products/receipt-printers/11-propos-pp9000eu "PROPOS PP9000EU — Official product page"

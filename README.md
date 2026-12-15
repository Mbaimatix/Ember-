# Ember: campus order site (local demo)

> **DEMO PREVIEW · NOT FOR SALE.** This runs on your laptop only. Do not deploy it anywhere.
> It has an 18+ age gate and a health warning on the shop page.

A buyer scans a QR code, picks cigarettes and a delivery point on campus, and taps **Place order**.
The seller gets a push notification on their phone (ntfy). The buyer can also send the order on
WhatsApp with one tap.

---

## 1. One-time setup

1. **Install Node.js 20 or newer** from <https://nodejs.org> (choose the "LTS" button). Restart the laptop afterwards.
2. Open **PowerShell** in this `app` folder. In File Explorer, open the `app` folder, click the address bar, type `powershell` and press Enter.
3. Install the app's parts (this takes a few minutes the first time):
   ```
   npm install
   ```
4. Create your settings file. Copy `.env.example` to a new file named `.env.local`:
   ```
   copy .env.example .env.local
   ```
   Open `.env.local` in Notepad and fill it in:

   | Setting | What to put |
   |---|---|
   | `ADMIN_PIN` | A 4 to 8 digit PIN for the admin page, e.g. `7391` (pick your own) |
   | `SELLER_WHATSAPP` | Seller's WhatsApp number in the form `2547XXXXXXXX` (no `+`, no spaces) |
   | `NTFY_TOPIC` | A long random name, e.g. `ember-demo-k3m9q2x7v4pw`. **Treat it like a password.** Anyone who knows it can read the alerts. |
   | `CALLMEBOT_APIKEY` | Leave empty unless you set up CallMeBot (section 5) |

   `.env.local` is never committed to git.

## 2. Start the site

```
npm run dev -- -H 0.0.0.0
```

Leave this window open while the demo runs. On the laptop, open <http://localhost:3000>.
The `-H 0.0.0.0` part lets phones on the **same Wi-Fi** reach the laptop.

Windows may ask whether Node.js can use the network. Allow it on **Private networks**.

## 3. Get order alerts on your phone (ntfy)

1. Install **ntfy** from the Play Store or the App Store.
2. Open it, tap **+** (Subscribe to topic) and type exactly the `NTFY_TOPIC` value from `.env.local`.
   Leave the server as `ntfy.sh`.
3. Test it from PowerShell (replace the topic name with yours):
   ```
   curl.exe -d "test" ntfy.sh/ember-demo-k3m9q2x7v4pw
   ```
   Your phone should buzz within a few seconds.

Every new order sends a high-priority alert titled like `New order EMB-4K7Q · KES 90`, with the
items, delivery point and buyer's details. Tapping it opens the admin page (on the same Wi-Fi).

## 4. Make the QR code and poster

With the laptop on the Wi-Fi the phones will use:

```
npm run qr
```

This writes:
- `app/public/qr.png`: a plain QR code
- `qr-poster.png` (in the folder above `app`): a 1080×1350 poster to show or print

**The QR only works for phones on the same Wi-Fi as the laptop, and only while
`npm run dev -- -H 0.0.0.0` is running.** If the laptop's Wi-Fi address changes (a new network,
or a router restart), run `npm run qr` again.

## 5. WhatsApp alerts

**A. Buyer's button (works with no setup).** After ordering, the buyer sees **Also send on WhatsApp**.
It opens WhatsApp with the order already typed out, addressed to `SELLER_WHATSAPP`.

**B. Automatic message to the seller (optional, CallMeBot).** CallMeBot is a free *personal-use*
WhatsApp gateway. To try it:
1. Go to <https://www.callmebot.com/blog/free-api-whatsapp-messages/> and save the bot's phone
   number shown there to your contacts. (In December 2026 the page said the bot was full and hid
   the number. Check back later if it still does.)
2. From the seller's WhatsApp, send the bot this message: `I allow callmebot to send me messages`
3. The bot replies with an API key. Put it in `.env.local` as `CALLMEBOT_APIKEY=...` and restart the site.

If the key is empty, this step is skipped silently. If CallMeBot is down, the order still goes
through and the push alert still fires. Each alert works on its own.

A real business would use the official WhatsApp Business Cloud API (Meta) with an approved
message template instead. That needs a verified business account and is not built here.

## 6. The admin page

Open <http://localhost:3000/admin> (or tap the ntfy alert) and enter the PIN. You stay signed in for 12 hours.

- **Orders** update every 5 seconds, newest first. A new order flashes orange and chimes.
  Tap anywhere on the page once after opening it, because browsers only play sound after a tap.
- **On the way / Delivered / Cancel** buttons change the order's status. **Cancel puts the stock back.**
- **Phone numbers** are tap-to-call links.
- **Stock**: use − and + to nudge a count, or type a number in "Set to" and press Save.
- **Cancel** also takes the order off the list. **Remove** (on delivered orders) hides it but it still
  counts in revenue. Find removed orders in the **Removed** tab, where **Restore** brings them back.
- **Mark paid** when the buyer pays. Today shows **Collected** (paid) and **Still owed**.
- **Search** by code, name, phone or note, and filter by status or delivery point.
- **Regular** tag: the buyer's phone number has ordered before ("Regular · 3rd order").
- **Shop** card: **Close shop** stops new orders (buyers see "We're closed right now"). Set the
  delivery time buyers are told ("about 15 min").
- **Today**: orders, revenue, collected, still owed and sticks sold per product (Nairobi time,
  cancelled orders not counted).
- **Analytics** (button at the top): which cigarettes sell fastest, sticks per day, how many days
  of stock are left, a "Restock soon" warning, sales per day, busiest hours, orders per delivery
  point and buyer ratings. Choose Today, 7 days or 30 days.
- **Download CSV**: every order (including cancelled and removed) as a spreadsheet for Excel or
  Google Sheets.
- **Low-stock alert**: you get an ntfy push when a product drops to 5 left, and again when it sells out.

### What buyers see after ordering

- A live tracker: Order received → On the way → Delivered, updating by itself, with your delivery time.
- **Cancel order** for the first 2 minutes, while the order is still New. The stock goes back.
- Once delivered, **How was your delivery?** with Good / Not good and an optional comment.
  You see the rating on the order and in Analytics.
- Their phone remembers name, phone and delivery point for next time (they can untick this),
  and the shop shows **Your last order** with **Track it** and **Order again**.

## How stock works

- Each product has a live stock count, shown on the shop as "18 left", "Only 4 left" (5 or fewer) or "Sold out".
- When an order is placed, the server re-checks stock and takes it off **in one step**. If any item
  asks for more than is left, the whole order is refused ("Only 3 Rothmans Mint left") and nothing changes.
- Prices are always taken from the database, never from the buyer's phone.
- A buyer can take at most 10 of any one item per order.
- The shop refreshes stock every 10 seconds and right after each order.
- Cancelling an order in admin returns its stock.
- One device can place at most 5 orders a minute.

## How to reset the demo

```
npm run seed
```

This deletes all orders and puts every product back to its starting stock
(Oris Double Apple 40, Oris Strawberry 40, Rothmans Mint 30, Dunhill Single Switch 25, Dunhill Double Switch 25).
The data lives in `app/data/ember.db`.

## Other commands

| Command | Does |
|---|---|
| `npm run build` then `npm start -- -H 0.0.0.0` | Faster production version of the site |
| `npm run images` | Re-make the product photos from the `.jfif` files in the folder above |
| `npm run texture` | Re-make the lava and charred-wood background textures |

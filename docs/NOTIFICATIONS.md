<!--
=============================================================
FILE: docs/NOTIFICATIONS.md
PURPOSE: Every notice Rotavo Motors sends on its own, who gets it, and
         whether the person can switch it off.
PROJECT: Rotavo Motors
=============================================================
-->

# Automatic notices

Every notice below is created by the server. Texts never contain amounts,
names, phone numbers, emails or private message text. People switch notices
off in **Account → Notification settings**. Security and account notices
can never be switched off, so a stolen session cannot silence a sign-in
alert or a moderation decision.

The test `backend/tests/notificationsDoc.test.js` fails if a notification
type exists in the code but is missing from this table, or if the
"Can be switched off" column disagrees with the code.

| Type | Who gets it | When | Can be switched off |
|---|---|---|---|
| `enquiry.new` | Seller | A buyer sends an enquiry | Yes |
| `message.new` | Buyer or seller | A new chat message arrives | Yes |
| `review.new` | Seller | A buyer rates them | Yes |
| `review.reply` | Buyer | The seller replies to their review (first reply only) | Yes |
| `listing.sold` | Seller | A listing is marked sold | Yes |
| `listing.approved` | Seller | A moderator approves a listing | No |
| `listing.rejected` | Seller | A moderator rejects a listing | No |
| `listing.removed` | Seller | A moderator removes a listing | No |
| `listing.resubmitted` | Seller | A changed listing goes back for review | No |
| `listing.expiring` | Seller | A listing is close to expiring | Yes |
| `listing.expired` | Seller | A listing has expired | No |
| `listing.renewed` | Seller | A listing was renewed | No |
| `viewing.booked` | Seller | A buyer books a viewing | Yes |
| `viewing.cancelled` | Buyer or seller | A viewing is cancelled | Yes |
| `viewing.reminder` | Buyer and seller | A confirmed viewing is near | Yes |
| `viewing.followup` | Buyer | 3 to 14 days after a completed viewing: "rate your seller" | Yes |
| `offer.new` | Seller | A buyer makes an offer | Yes |
| `offer.update` | Buyer or seller | An offer is answered, countered or expires | Yes |
| `auction.outbid` | Bidder | Someone bids higher | Yes |
| `auction.ending` | Bidders | An auction ends within the hour | Yes |
| `auction.bid` | Seller | Their auction gets its first bid, or the hidden reserve price is met | Yes |
| `auction.won` | Winner | An auction is won | No |
| `auction.ended` | Seller | An auction has ended | No |
| `auction.approved` | Seller | A moderator approves an auction | No |
| `auction.rejected` | Seller | A moderator rejects an auction | No |
| `alert.savedSearch` | Buyer | A new car matches a saved search | Yes |
| `alert.priceDrop` | Buyer | A saved car gets cheaper | Yes |
| `alert.savedCar` | Buyer | A saved car is reserved or sold | Yes |
| `verification.approved` | Seller | Seller verification approved | No |
| `verification.rejected` | Seller | Seller verification rejected | No |
| `verification.revoked` | Seller | Seller verification withdrawn | No |
| `security.alert` | Account owner | Sign-in or account-change alert | No |
| `system` | Anyone | General notices that do not fit above | No |
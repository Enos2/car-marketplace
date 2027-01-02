<!--
=============================================================
FILE: docs/AUDIT.md
PURPOSE: Every kind of entry the audit log can hold: what it means, who
         writes it, and which admin warning reads it.
PROJECT: Rotavo Motors
=============================================================
-->

# The audit log: what each entry means

The audit log is append-only: the application cannot change or delete an
entry. Each entry has an action name, who did it (the actor, empty when the
system or a stranger did it), the request's address and browser, and a few
small facts (never a password, a token, an email address or message text).

You can read it at `/admin/audit-logs` and download a filtered copy (that
download is itself recorded as `audit.exported`).

The test `backend/tests/auditDoc.test.js` fails when the code writes an action
that is not listed here, or when an action listed here no longer exists.

## Sign-in and sessions

| Action | Written when | Read by |
| --- | --- | --- |
| `auth.register` | A new account is created | `signups_burst` warning |
| `auth.register.refused` | A sign-up is refused because the address already has an account (no actor, no email) | `signup_probing` warning |
| `auth.login.success` | A sign-in completes (with two-factor, the entry says which kind of code) | Account activity list |
| `auth.login.failed` | A wrong password. Also written for an address with no account: then there is no actor and no email, only a flag | Account activity list (known accounts only), `credential_stuffing` warning, the failed sign-ins list |
| `auth.login.locked` | A sign-in is tried on a locked account | Account activity list, admin "blocked while locked" number |
| `auth.logout` | One sign-out | History only |
| `auth.logout.all` | "Sign out everywhere" | Account activity list |
| `auth.session.revoked` | The owner ends one device | Account activity list |
| `auth.refresh.reuse_detected` | An old session token was used again, so those sessions were ended | Account activity list (the `token_reuse` warning counts the ended sessions themselves, not this entry) |

## Passwords and email address

| Action | Written when | Read by |
| --- | --- | --- |
| `auth.password.changed` | The owner changes the password | Account activity list |
| `auth.password.change.failed` | A password change with the wrong current password | Account activity list, security checkup, `password_change_failures` warning |
| `auth.password.reset.requested` | A reset link is asked for. Also written for an address with no account (no actor, no email) | Account activity list (known accounts only), `reset_flood` warning, the reset-request addresses list |
| `auth.password.reset` | A reset link is used to set a new password | Account activity list, `resets_completed` warning |
| `auth.email.change.requested` | The owner asks to change the email address (the new address is stored masked) | Account activity list |
| `auth.email.change.failed` | An email change with the wrong password | Account activity list, `email_change_failures` warning |
| `auth.email.changed` | The new address is confirmed (stored masked) | Account activity list, `email_changes` note |
| `auth.email.verified` | A confirm-your-email link is used | Account activity list |

## Two-factor

| Action | Written when | Read by |
| --- | --- | --- |
| `auth.mfa.enabled` | Two-factor is switched on | Account activity list |
| `auth.mfa.disabled` | Two-factor is switched off | Account activity list, `mfa_disabled` warning |
| `auth.mfa.failed` | A wrong two-factor code | Account activity list, failed two-factor number, security checkup |
| `auth.mfa.locked` | A two-factor code is tried on a locked account | Account activity list, `mfa_locked` warning |
| `auth.mfa.backup_codes.regenerated` | Backup codes are replaced | Account activity list |

## Accounts

| Action | Written when | Read by |
| --- | --- | --- |
| `account.exported` | The owner downloads their data | History only |
| `account.delete.failed` | Closing an account with a wrong password | History only |
| `account.deleted` | An account is closed | Nothing (history only) |

## Administrator decisions

| Action | Written when | Read by |
| --- | --- | --- |
| `vehicle.approve` | A listing is approved | History only |
| `vehicle.reject` | A listing is rejected (with the reason) | History only |
| `vehicle.remove` | A listing is removed (with the reason) | `removals_burst` warning |
| `vehicle.restore` | A removed listing is restored | History only |
| `vehicle.feature` | A listing is marked featured | History only |
| `vehicle.unfeature` | A listing stops being featured | History only |
| `user.suspend` | An account is suspended (with the reason) | `suspensions_burst` warning |
| `user.reactivate` | A suspended account is reactivated | History only |
| `user.signout` | An administrator ends every session of an account (with the reason; the owner is not shown it) | History only |
| `user.activity.viewed` | An administrator opens one account's security activity (no reason is asked; the entry records who looked) | `records_viewed` warning |
| `user.unlock` | An administrator clears an account's sign-in lockout (with the reason, and whether it was locked) | History only |
| `report.open` | A report is set back to open | History only |
| `report.reviewing` | A report is marked as being reviewed | History only |
| `report.resolved` | A report is resolved | History only |
| `report.dismissed` | A report is dismissed | History only |
| `review.remove` | A review is hidden (with the reason) | History only |
| `review.restore` | A hidden review is shown again | History only |
| `auction.approve` | An auction is approved | History only |
| `auction.reject` | An auction is rejected | History only |
| `auction.cancel` | An auction is cancelled | History only |
| `auction.settle` | An ended auction is marked settled | History only |
| `verification.viewed` | An administrator opens a seller's private verification record | `records_viewed` warning |
| `verification.approve` | A seller is verified | History only |
| `verification.reject` | A verification request is rejected (with the reason) | History only |
| `verification.revoke` | A verified seller loses the badge (with the reason) | History only |
| `viewing.receipt.mark_viewed` | An administrator marks a viewing receipt as seen | History only |
| `viewing.reschedule` | An administrator moves a viewing | History only |
| `offer.admin_cancel` | An administrator cancels an open offer | History only |
| `payment.refunded` | An administrator refunds a payment | History only (the `refunds_waiting` warning reads the payment itself) |
| `listing.unpromote` | An administrator switches off a seller's promotion (the seller is told) | History only |
| `admin.revenue.export` | The revenue report is downloaded | `admin_exports` warning |
| `audit.exported` | The audit log is downloaded | `admin_exports` warning |

## Sellers and the system

| Action | Written when | Read by |
| --- | --- | --- |
| `verification.submitted` | A seller sends a verification request | History only |
| `listing.duplicate` | A seller copies a listing | History only |
| `listings.bulk_price` | A seller changes many prices at once | History only |
| `vehicles.imported` | A seller imports listings from a file | History only |
| `vehicles.exported` | A seller downloads their listings | History only |
| `team.invite` | A seller invites a team member | History only |
| `team.accept` | A team invitation is accepted | History only |
| `team.remove` | The owner removes a team member | History only |
| `team.leave` | A team member leaves | History only |
| `listing.auto_hold` | Reports from trusted accounts put a listing on hold (no actor) | History only |
| `payment.paid` | A payment result arrives and is applied (no admin involved) | History only |
| `payment.review` | A payment result needs a person to look at it (no admin involved) | History only (the `payments_review` warning reads the payment itself) |
| `payment.not_applied` | A paid promotion could not start (no admin involved) | History only (the `refunds_waiting` warning reads the payment itself) |

<!--
=============================================================
END OF FILE: docs/AUDIT.md
PROJECT: Rotavo Motors
=============================================================
-->
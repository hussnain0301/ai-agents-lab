# Eval report

Model: `qwen2.5:0.5b` | Tickets: 15 | Generated: 2026-11-26T17:27:35.107Z

| | Valid output | Category correct | Priority correct | Both correct |
|---|---|---|---|---|
| Baseline (raw model) | 100% | 27% | 40% | 13% |
| Harness | 100% | 47% | 53% | 33% |

Tickets that needed a repair retry: 0 | Fallbacks: 0

## Per ticket

| # | Ticket | Expected | Baseline | Harness |
|---|---|---|---|---|
| 1 | I was charged twice for my subscription this month. Please refund the extra payment. | billing / high | technical / high | billing / high |
| 2 | The app crashes every time I open the settings page on Android 14. | technical / high | technical / high | technical / high |
| 3 | I forgot my password and the reset email never arrives. | account / high | technical / high | technical / high |
| 4 | My parcel was supposed to arrive on Monday but tracking hasn't updated in a week. | shipping / medium | technical / high | shipping / medium |
| 5 | Do you offer a discount for students? | billing / low | technical / high | billing / high |
| 6 | It would be great if you added a dark mode to the dashboard. | other / low | technical / high | technical / high |
| 7 | The export to CSV button gives a 500 error, but I can copy the table manually for now. | technical / medium | technical / high | billing / medium |
| 8 | How do I change the email address on my account? | account / low | technical / high | account / high |
| 9 | I received a blue jacket but I ordered a black one. | shipping / medium | technical / high | technical / low |
| 10 | Someone logged into my account from another country and changed my details! | account / high | technical / high | account / high |
| 11 | Can I get a copy of last month's invoice for my accountant? | billing / low | technical / high | account / high |
| 12 | Your website has been down for two hours and I can't place any orders. | technical / high | technical / high | account / low |
| 13 | We'd like to discuss a partnership with your company. | other / low | technical / high | account / high |
| 14 | The box arrived crushed and the glass inside is broken. | shipping / high | technical / high | technical / high |
| 15 | Images load slowly on the product page, it takes a few seconds. | technical / medium | technical / high | technical / medium |

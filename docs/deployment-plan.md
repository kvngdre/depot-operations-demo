# Deployment plan

**Status:** proposed. Nothing has been created on AWS.

One small server runs the whole system with Docker Compose. A proxy in front handles HTTPS and is the only part the internet can reach.

```
visitor --HTTPS--> proxy --> web app --> API --> PostgreSQL
                   (only this one is public)
```

## Cost

Prices are for US East (N. Virginia), looked up in December 2026. Check them again in the AWS pricing calculator before launching. A month is 730 hours.

| Item                              | Price              | Per month  |
| --------------------------------- | ------------------ | ---------- |
| `t4g.small` server (2 CPUs, 2 GB) | $0.0168 per hour   | $12.26     |
| Public address (IPv4)             | $0.005 per hour    | $3.65      |
| 20 GB disk (gp3)                  | $0.08 per GB-month | $1.60      |
| **Total**                         |                    | **$17.51** |

- **$100 of credits lasts about 5.7 months.** The Free plan ends after 6 months or when credits run out, whichever comes first.
- AWS offers up to another $100 for completing set-up activities.
- When the Free plan ends, the account closes and **the live link stops working**. AWS keeps the data for 90 days. Keeping the link alive means upgrading to the Paid plan, which costs about $17.51 a month once credits are used.
- A web address may cost extra, and might not be payable with credits.
- Traffic from a few reviewers should fall within AWS's free allowance. This has not been priced.
- The server's CPU credit mode is set to `standard`, so a busy spell slows it down and does not add charges.

## Who does what

The AWS steps need your identity, card and sign-in, so you do them. Never paste a password or an access key into a chat or a file in this repository.

### You

1. **Create the AWS account** and choose the **Free plan**. AWS asks for an email address, a phone number and a card. The account is your billing identity, so use an email you will keep.
2. **Turn on two-step sign-in (MFA)** for that main login. Anyone who gets into it controls everything, including spending.
3. **Create a budget alert** in Billing, for example at $20 a month. It emails you. It does not stop spending.
4. **Choose a web address.** HTTPS certificates are issued to a name, so the server needs one. Either buy a domain or use a free subdomain service.
5. **Launch the server (EC2)**, following exact settings that will be provided: size, disk, and a firewall ("security group") that lets in only ports 80 and 443. Port 80 only redirects to HTTPS.
6. **Point the web address at the server** by adding one DNS record.
7. **Open a terminal on the server** from the AWS website (Session Manager) and paste the provided commands. This needs no SSH key and no extra open port.
8. **Check the live link**, then approve sharing it.

### Prepared in this repository

- A production Compose file that publishes only the proxy's ports
- The proxy's configuration, with HTTPS and `Strict-Transport-Security`
- A set-up script that creates new random passwords on the server itself, so nobody has to copy them
- Images built by GitHub Actions for the server's processor type (ARM). Building them on a 2 GB server would be slow and could run out of memory.
- The scheduled demo data reset
- Step-by-step instructions with the exact values to enter
- The checks in the [deployment checklist](deployment-checklist.md), including the forged-address test

## Still to decide

- The proxy. The suggestion is Caddy, because it gets and renews HTTPS certificates by itself. It would be a new tool.
- The web address
- The demo data reset interval
- What happens when the Free plan ends

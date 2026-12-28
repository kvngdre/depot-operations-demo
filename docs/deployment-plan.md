# Deployment plan

**Status:** on hold. The files are ready and tested, and nothing has been created on AWS.

One small server runs the whole system with Docker Compose. Caddy, a proxy, handles HTTPS and is the only part the internet can reach. The reasons are in [ADR 0008](adr/0008-deployment.md).

```
visitor --HTTPS--> Caddy --> web app --> API --> PostgreSQL
                   (only this one is public)
```

## Cost

Prices are for US East (N. Virginia), from AWS's official price list files ([servers and disks](https://pricing.us-east-1.amazonaws.com/offers/v1.0/aws/AmazonEC2/current/us-east-1/index.csv), published 24 December 2026, and [addresses](https://pricing.us-east-1.amazonaws.com/offers/v1.0/aws/AmazonVPC/current/us-east-1/index.csv), published 14 December 2026). A month is 730 hours.

| Item                              | Price              | Per month  |
| --------------------------------- | ------------------ | ---------- |
| `t4g.small` server (2 CPUs, 2 GB) | $0.0168 per hour   | $12.26     |
| Public address (IPv4)             | $0.005 per hour    | $3.65      |
| 20 GB disk (gp3)                  | $0.08 per GB-month | $1.60      |
| **Total**                         |                    | **$17.51** |

- **$100 of credits lasts about 5.7 months.** The Free plan ends after 6 months or when credits run out, whichever comes first.
- **It may cost less.** AWS runs a separate free trial of 750 hours a month of `t4g.small`, which covers one server running all month. Its [T4g page](https://aws.amazon.com/ec2/instance-types/t4/) and [FAQ](https://aws.amazon.com/ec2/faqs/) give an end date of 31 December 2027, but some other AWS pages still say 2026. If it applies, the total is about $5.25 a month. Do not count on it: check the first days of the bill.
- AWS offers up to another $100 for completing set-up activities.
- When the Free plan ends, the account closes and **the live link stops working**. AWS keeps the data for 90 days. Keeping the link alive means upgrading to the Paid plan, which costs about $17.51 a month once credits are used.
- A web address may cost extra, and might not be payable with credits.
- Traffic from a few reviewers should fall within AWS's free allowance. This has not been priced.
- The server's CPU credit mode is set to `standard`, so a busy spell slows it down. In the other mode, `unlimited`, it could add $0.04 per CPU per hour.

## Memory

The server has 2 GB, and Ubuntu and Docker need roughly 600 MB of it.

| Part       | Limit    | Highest seen on ARM64 in CI |
| ---------- | -------- | --------------------------- |
| Caddy      | 128 MB   | 36 MB                       |
| Web app    | 384 MB   | 73 MB                       |
| API        | 384 MB   | 59 MB                       |
| Demo reset | 128 MB   | 72 MB                       |
| PostgreSQL | 384 MB   | 108 MB                      |
| **Total**  | 1,408 MB | 348 MB                      |

These were measured on an ARM64 machine while the browser tests and a data reset ran. CI measures again on every change, and fails if anything is stopped for lack of memory. During an update, a short task with a 256 MB limit also runs. The set-up script adds 1 GB of swap space on the disk as a reserve.

## Who does what

The AWS steps need your identity, card and sign-in, so you do them. Never paste a password or an access key into a chat or a file in this repository. No step needs it.

### You

1. **Create the AWS account** and choose the **Free plan**. AWS asks for an email address, a phone number and a card. The account is your billing identity, so use an email you will keep.
2. **Turn on two-step sign-in (MFA)** for that main login. Anyone who gets into it controls everything, including spending.
3. **Create a budget alert** in Billing, for example at $20 a month. It emails you. It does not stop spending.
4. **Choose a web address.** HTTPS certificates are issued to a name, so the server needs one. Either buy a domain or use a free subdomain service.
5. **Make the images public.** GitHub publishes them privately the first time. On GitHub, open your profile, then Packages. For both `depot-operations-demo/api` and `depot-operations-demo/web`, open Package settings and change the visibility to Public. They hold the same code as this public repository. CI searches every layer for secrets and private data before publishing.
6. **Create a role for the server** in IAM, with the AWS policy `AmazonSSMManagedInstanceCore`. A role is a set of permissions a server can hold. This one lets you open its terminal from the AWS website, and nothing else.
7. **Launch the server (EC2)** with these settings:

   | Setting            | Value                                                                  |
   | ------------------ | ---------------------------------------------------------------------- |
   | Region             | US East (N. Virginia)                                                  |
   | System image       | Ubuntu Server 24.04 LTS, **64-bit (Arm)**                              |
   | Instance type      | `t4g.small`                                                            |
   | Key pair           | **Proceed without a key pair**. Nobody signs in with SSH.              |
   | Firewall           | Allow HTTP (80) and HTTPS (443) from anywhere. **Untick "Allow SSH"**. |
   | Public address     | IPv4 only. No IPv6.                                                    |
   | Storage            | 20 GB, gp3                                                             |
   | IAM profile        | The role from step 6                                                   |
   | Credit mode        | Standard                                                               |
   | Metadata version   | V2 only                                                                |
   | Metadata hop limit | 1, so that containers cannot use the server's role                     |

8. **Give the server a fixed address** (Elastic IP), so it survives a restart. It costs the same as the address in the table above. If you delete the server, release the address too, or it keeps costing money.
9. **Point the web address at the server** by adding one DNS record of type A. Do this before the next step, because Caddy needs it to get the certificate.
10. **Open a terminal on the server** from the AWS website: select the server, then Connect, then Session Manager. It needs no key and no open port. Paste these commands, with your own address in place of `depot.example.com`:

    ```bash
    curl -fsSLO https://raw.githubusercontent.com/kvngdre/depot-operations-demo/main/deploy/setup.sh
    ```

    ```bash
    sudo bash setup.sh depot.example.com
    ```

    The script installs Docker, creates the passwords on the server without showing them, pulls the images and starts everything. Run it again to update.

11. **Check the live link**, then approve sharing it.

### Prepared in this repository

| File                         | What it does                                                                                                 |
| ---------------------------- | ------------------------------------------------------------------------------------------------------------ |
| `deploy/compose.yml`         | Runs the published images. Only Caddy's ports are open.                                                      |
| `deploy/Caddyfile`           | HTTPS, `Strict-Transport-Security`, and the visitor's true address                                           |
| `deploy/setup.sh`            | Sets up or updates the server, and creates the passwords there                                               |
| `deploy/reset.sh`            | Resets the demo data now. The `reset` container does it every six hours ([ADR 0009](adr/0009-demo-reset.md)) |
| `deploy/check.sh`            | Checks the open ports and the memory used                                                                    |
| `deploy/check-image.sh`      | Searches every layer of an image for secrets, `.env` files and personal data                                 |
| `e2e/forged-address.spec.ts` | The forged-address test                                                                                      |
| `.github/workflows/ci.yml`   | Builds the ARM64 images, runs all of the above on ARM64, then publishes after a merge                        |

## Forged-address test

The API allows 30 sign-ins per address in 15 minutes. The test signs in again and again in a real browser, sending a different forged address each time.

| Set-up                                    | Result                                            |
| ----------------------------------------- | ------------------------------------------------- |
| As deployed                               | Refused after 30                                  |
| Caddy set wrongly to believe visitors     | Refused after 30, because the API's setting holds |
| Both Caddy's and the API's settings wrong | Not refused, so the test does detect the problem  |

From a second real address, sign-in still worked. The limit is per visitor, not shared by everyone behind Caddy. These runs were on one computer. The test is repeated on AWS from outside.

## Still to decide

- The web address
- What happens when the Free plan ends

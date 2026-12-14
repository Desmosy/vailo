# Share links

A shared trek gets a short link such as `synoh.app/s/v3mxw6v`. The link is printed on the Story Card, copied by "Copy link", and shown in link previews. Each share option (Instagram story, Facebook story, Facebook group, Copy link, More) gets its own code, so Staff can see which one brings people in.

## How a link travels

1. Someone opens `https://synoh.app/s/v3mxw6v`.
2. Vercel passes it on to the `share` edge function of the production Supabase project (the first two rewrites in `vercel.json`). The address bar keeps `synoh.app`.
3. For a person, the function counts the visit and answers with a redirect (302) to `https://synoh.app/t/<trek id>?via=<code>`.
4. For a link-preview robot (Facebook, WhatsApp, Slack and so on, matched by user agent), it answers with a small page of tags: the trek's title, description and card. Robots are not counted.

Why a redirect and not a page that moves on by itself: hosted Supabase serves any HTML from an edge function as `text/plain` in a sandbox (`content-security-policy: default-src 'none'; sandbox`), to stop phishing pages on `supabase.co`. A page would show as source code and never move on. Redirects are not affected. If trek-specific previews ever stop working for a robot that needs `text/html`, the page has to be served from synoh.app itself, for example by a Vercel function.

Story Cards work the same way: `synoh.app/card/<code>.png` is drawn by the function.

## The three settings

They must all name the same address. With `EXPO_PUBLIC_SHARE_URL` and `SHARE_BASE_URL` unset, links use the long `…supabase.co/functions/v1/share/s/…` address, which works but is hard to read. With either set but no rewrites, the short links lead nowhere.

| Where | Setting | Production value |
| --- | --- | --- |
| `vercel.json` | rewrites for `/s/:code` and `/card/:file` | `https://fescqeroqdcmuefbcxye.supabase.co/functions/v1/share/…` |
| `.env.production` | `EXPO_PUBLIC_SHARE_URL` (what "Copy link" and the share sheet use) | `https://synoh.app` |
| Supabase secret on the `share` function | `SHARE_BASE_URL` (what the card prints and previews use) | `https://synoh.app` |

The function's `APP_URL`, where links finally lead, defaults to `https://synoh.app` since commit `1eb0bae`. Older deployed versions had no default and answered every link with "This link is not set up yet." (503). If you see that, either redeploy the function from main or set the secret `APP_URL=https://synoh.app`.

The function is deployed separately from the site: a change under `supabase/functions/share` reaches production only with

```bash
supabase functions deploy share --project-ref fescqeroqdcmuefbcxye --use-api
```

Setting secrets needs the Owner or Administrator role in the Supabase organisation.

## Changing it

Order matters. Deploy the site with the rewrites first, check `https://synoh.app/s/<code>` opens a trek, and only then change the secret:

```bash
supabase secrets set SHARE_BASE_URL=https://synoh.app --project-ref fescqeroqdcmuefbcxye
```

The other way round, cards would print short links that lead nowhere until the site catches up. Secrets take effect on the function's next request; there is nothing to redeploy.

Cards already posted keep the address they were drawn with. The long addresses keep working, so nothing breaks.

## Other sites

The dev site and preview deployments have no `.env.production`, so their share sheets use the long function address of whichever Supabase project they point at. The rewrites in `vercel.json` always lead to the production function, so `/s/` links on a dev address show production treks.

## Checking it

```bash
curl -s -o /dev/null -w '%{http_code} %{redirect_url}\n' https://synoh.app/s/<code> -A 'Mozilla/5.0'
#   302 https://synoh.app/t/<trek id>?via=<code>
curl -s  https://synoh.app/s/<code> -A facebookexternalhit | grep -o 'og:url" content="[^"]*'
#   og:url" content="https://synoh.app/s/<code>
curl -s  https://synoh.app/s/<code> -A facebookexternalhit | grep -o 'url=[^"]*'
#   url=https://synoh.app/t/<trek id>?via=<code>
curl -sI https://synoh.app/card/<code>.png | grep -i content-type
#   content-type: image/png
```

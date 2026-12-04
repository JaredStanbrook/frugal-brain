import type { Child, FC } from "hono/jsx";
import { html } from "hono/html";

const NAV = [
  ["/", "Today"],
  ["/notes", "Notes"],
  ["/usage", "Usage"],
  ["/settings", "Settings"],
] as const;

export const Layout: FC<{ title: string; appName: string; path?: string; children?: Child }> = ({
  title,
  appName,
  path,
  children,
}) =>
  html`<!doctype html>${(
      <html lang="en">
        <head>
          <meta charset="utf-8" />
          <meta name="viewport" content="width=device-width, initial-scale=1" />
          <meta name="robots" content="noindex" />
          <title>{title === appName ? appName : `${title} · ${appName}`}</title>
          <link rel="stylesheet" href="/app.css" />
          <script src="/htmx.min.js" defer></script>
        </head>
        <body>
          <header>
            <a class="brand" href="/">
              {appName}
            </a>
            {path !== undefined && (
              <nav>
                {NAV.map(([href, label]) => (
                  <a href={href} aria-current={path === href ? "page" : undefined}>
                    {label}
                  </a>
                ))}
                <form class="inline" method="post" action="/logout">
                  <button class="quiet" type="submit">
                    Log out
                  </button>
                </form>
              </nav>
            )}
          </header>
          <main>{children}</main>
        </body>
      </html>
    )}`;

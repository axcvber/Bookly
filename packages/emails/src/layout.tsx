import type { CSSProperties, ReactNode } from 'react';
import { accentTokens } from '@bookly/shared';
import type { Business } from './types.js';

// Mail programs know tables and inline styles, and little else. The colours are those
// of docs/design/tokens.css, which cannot be used here.
const color = {
  page: '#efeded',
  panel: '#ffffff',
  tile: '#f5f3f3',
  text: '#1b1c1c',
  quiet: '#464747',
  primary: '#005136',
};
const font = "'Hanken Grotesk', system-ui, -apple-system, 'Segoe UI', Arial, sans-serif";
const text: CSSProperties = { margin: 0, fontFamily: font, color: color.text };

const layout = { role: 'presentation', width: '100%', cellPadding: 0, cellSpacing: 0, border: 0 };

interface LayoutProps {
  /** Shown next to the subject in the list of emails. */
  preview: string;
  title: string;
  /** The look of a business, for its customers. Otherwise that of Bookly. */
  brand?: Business | undefined;
  footer: ReactNode;
  children: ReactNode;
}

export function Layout({ preview, title, brand, footer, children }: LayoutProps) {
  return (
    <html lang="en" dir="ltr">
      <head>
        <meta httpEquiv="Content-Type" content="text/html; charset=UTF-8" />
        <meta name="viewport" content="width=device-width, initial-scale=1" />
        <meta name="color-scheme" content="light" />
        <title>{title}</title>
      </head>
      <body style={{ margin: 0, padding: 0, backgroundColor: color.page }}>
        <div
          data-skip-in-text="true"
          style={{ display: 'none', overflow: 'hidden', maxHeight: 0, opacity: 0 }}
        >
          {preview}
        </div>
        <table {...layout} style={{ backgroundColor: color.page }}>
          <tbody>
            <tr>
              <td align="center" style={{ padding: '32px 16px' }}>
                <table {...layout} style={{ maxWidth: 520 }}>
                  <tbody>
                    <tr>
                      <td style={{ padding: '0 8px 20px' }}>
                        <Brand business={brand} />
                      </td>
                    </tr>
                    <tr>
                      <td style={{ backgroundColor: color.panel, borderRadius: 20, padding: 28 }}>
                        <h1 style={{ ...text, fontSize: 24, lineHeight: '30px', fontWeight: 700 }}>
                          {title}
                        </h1>
                        {children}
                      </td>
                    </tr>
                    <tr>
                      <td style={{ padding: '20px 8px 0' }}>
                        <Quiet>{footer}</Quiet>
                      </td>
                    </tr>
                  </tbody>
                </table>
              </td>
            </tr>
          </tbody>
        </table>
      </body>
    </html>
  );
}

function Brand({ business }: { business: Business | undefined }) {
  const name = business?.name ?? 'Bookly';
  if (business?.logoUrl) {
    return (
      <img
        src={business.logoUrl}
        alt={name}
        height={44}
        style={{ display: 'block', height: 44, maxWidth: 200, border: 0, ...text }}
      />
    );
  }
  return <p style={{ ...text, fontSize: 18, lineHeight: '24px', fontWeight: 700 }}>{name}</p>;
}

export const Paragraph = ({ children }: { children: ReactNode }) => (
  <p style={{ ...text, marginTop: 12, fontSize: 16, lineHeight: '24px' }}>{children}</p>
);

export const Quiet = ({ children }: { children: ReactNode }) => (
  <p style={{ ...text, fontSize: 14, lineHeight: '20px', color: color.quiet }}>{children}</p>
);

/** The first line stands out. */
export function Facts({ lines }: { lines: (string | null)[] }) {
  const [first, ...rest] = lines.filter((line) => line !== null);
  return (
    <table {...layout} style={{ marginTop: 20 }}>
      <tbody>
        <tr>
          <td style={{ backgroundColor: color.tile, borderRadius: 14, padding: '16px 20px' }}>
            <p style={{ ...text, fontSize: 16, lineHeight: '24px', fontWeight: 600 }}>{first}</p>
            {rest.map((line) => (
              <p key={line} style={{ ...text, fontSize: 16, lineHeight: '24px' }}>
                {line}
              </p>
            ))}
          </td>
        </tr>
      </tbody>
    </table>
  );
}

interface ButtonProps {
  href: string;
  accentColor?: string | null | undefined;
  children: string;
}

/** In a table cell with its colour, because Outlook ignores the padding of links. */
export function Button({ href, accentColor, children }: ButtonProps) {
  const tokens = accentTokens(accentColor ?? color.primary);
  const background = tokens['--color-primary'];
  return (
    <table role="presentation" cellPadding={0} cellSpacing={0} border={0} style={{ marginTop: 24 }}>
      <tbody>
        <tr>
          <td style={{ backgroundColor: background, borderRadius: 14, padding: '16px 24px' }}>
            <a
              href={href}
              style={{
                ...{ ...text, display: 'inline-block', fontSize: 16, lineHeight: '20px' },
                ...{ fontWeight: 600, textDecoration: 'none' },
                color: tokens['--color-on-primary'],
              }}
            >
              {children}
            </a>
          </td>
        </tr>
      </tbody>
    </table>
  );
}

/** Below a button or the facts. */
export const Note = ({ children }: { children: ReactNode }) => (
  <div style={{ marginTop: 20 }}>
    <Quiet>{children}</Quiet>
  </div>
);

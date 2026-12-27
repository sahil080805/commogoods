# Common Goods

A responsive, component-based e-commerce frontend built with browser-native JavaScript modules. Product catalog data comes from the [DummyJSON Products API](https://dummyjson.com/docs/products). Authentication and checkout are intentionally simulated in the browser; this project does not collect payment details or create server accounts.

## Run locally

Requires Node.js 18 or newer.

```sh
npm start
```

Open `http://localhost:4173`. No package installation is needed.

## Storefront features

- Live product catalog with category filtering, search, sorting, product details, skeleton loading, retryable errors, and an empty state.
- Cart drawer with item quantities, removal, subtotal, and a free-shipping threshold.
- Local demo sign-in, saved favourites, and cart persistence using `localStorage`.
- Validated demo checkout with an order confirmation and no payment processing.
- Responsive layout, lazy-loaded product imagery, and reduced-motion support.

## Publish

The project is static and includes `netlify.toml` and `vercel.json`. Import this directory into Netlify or Vercel, or deploy it with the provider’s CLI. No build step is required; the publish directory is the project root. The product API and Google Fonts require a network connection in the visitor’s browser.

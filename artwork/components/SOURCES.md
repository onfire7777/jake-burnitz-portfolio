# Portfolio control sources

The “Explore my work” link uses the local shadcn/ui Radix Button with `asChild`. A native anchor retains its URL, accessible name, and keyboard behavior. The checked-in component matches the publisher source with imports adjusted for the installed `clsx` and Radix Slot packages. [Publisher source](https://github.com/shadcn-ui/ui/blob/f171c8ffcd10316e1133fc176d5c67cbe862c03c/apps/v4/registry/new-york-v4/ui/button.tsx) · [MIT license](shadcn-LICENSE.txt)

The link incorporates Dillion Verma’s Interactive Hover Button from Magic UI. It keeps the expanding dot, outgoing text, and incoming arrow treatment from the published component. The portfolio renders it once as HTML, colors it to match the page, hides the decorative copy from assistive technology, and provides a static reduced-motion state. [21st.dev listing](https://preview.21st.dev/@dillionverma/components/interactive-hover-button) · [Publisher source](https://github.com/magicuidesign/magicui/blob/2ef6969696aa8ddea19dbaf9a77536285e318694/apps/www/registry/magicui/interactive-hover-button.tsx) · [MIT license](magicui-LICENSE.txt)

Run `npm run build:studio` after changing the component. It updates the marked slot in `site/index.html`. The deployed style sheet includes both license notices.

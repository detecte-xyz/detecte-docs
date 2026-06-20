import createMDX from "@next/mdx";
import remarkGfm from "remark-gfm";
import rehypePrettyCode from "rehype-pretty-code";
import rehypeSlug from "rehype-slug";

const withMDX = createMDX({
  extension: /\.mdx?$/,
  options: {
    remarkPlugins: [remarkGfm],
    rehypePlugins: [
      rehypeSlug,
      [
        rehypePrettyCode,
        {
          theme: { dark: "github-dark-default", light: "github-light" },
          keepBackground: false,
        },
      ],
    ],
  },
});

export default withMDX({
  pageExtensions: ["ts", "tsx", "md", "mdx"],
  experimental: { mdxRs: false },
});

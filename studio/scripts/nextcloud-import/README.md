# Nextcloud User Manual import

Converts the user manual from the public Nextcloud documentation repository
(reStructuredText, licensed CC BY 3.0) into Sanity NDJSON that matches this
project's `article` and `category` schema, then imports it into a separate
`nextcloud` dataset. The original `production` dataset is not touched.

What the converter does:

- one article per manual page; pages over ~12,000 characters are split into one
  article per top-level section
- headings, paragraphs, lists, notes/warnings (as block quotes), inline code and
  links become Portable Text; images are dropped
- seven categories by manual area; tags from a keyword list; related articles
  from cross-references, then sibling sections and the same category
- `publishedAt` is the date of the page's last commit
- every article ends with an attribution line linking the source page and the
  licence, noting the changes made

Run it:

```bash
git clone --filter=blob:none https://github.com/nextcloud/documentation.git /tmp/nc-docs
python3 -m venv /tmp/nc-venv && /tmp/nc-venv/bin/pip install docutils
/tmp/nc-venv/bin/python convert.py /tmp/nc-docs /tmp/nextcloud.ndjson

cd ../..   # studio/
npx sanity datasets create nextcloud --visibility public --embeddings \
  --embeddings-projection '{ _type == "article" => { title, summary, body, tags } }'
npx sanity dataset import /tmp/nextcloud.ndjson nextcloud --replace
```

Document IDs are deterministic (`nc-article-<slug>`, `nc-category-<slug>`), so
re-running the import with `--replace` updates articles in place.

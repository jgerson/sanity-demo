import { defineQuery } from "next-sanity";

export const CATEGORIES_QUERY = defineQuery(`
  *[_type == "category" && defined(slug.current)] | order(title asc) {
    _id,
    title,
    "slug": slug.current,
    description,
    "articleCount": count(*[_type == "article" && references(^._id)])
  }
`);

export const RECENT_ARTICLES_QUERY = defineQuery(`
  *[_type == "article" && defined(slug.current)] | order(coalesce(publishedAt, _createdAt) desc) [0...10] {
    _id,
    title,
    "slug": slug.current,
    summary,
    "category": category->{ title, "slug": slug.current }
  }
`);

export const CATEGORY_QUERY = defineQuery(`
  *[_type == "category" && slug.current == $slug][0] {
    _id,
    title,
    description,
    "articles": *[_type == "article" && references(^._id) && defined(slug.current)] | order(title asc) {
      _id,
      title,
      "slug": slug.current,
      summary
    }
  }
`);

export const ARTICLE_QUERY = defineQuery(`
  *[_type == "article" && slug.current == $slug][0] {
    _id,
    title,
    summary,
    body,
    tags,
    publishedAt,
    _updatedAt,
    "category": category->{ title, "slug": slug.current },
    "related": relatedArticles[]->{ _id, title, "slug": slug.current }
  }
`);

export const ARTICLE_SLUGS_QUERY = defineQuery(`
  *[_type == "article" && defined(slug.current)]{ "slug": slug.current }
`);

export const CATEGORY_SLUGS_QUERY = defineQuery(`
  *[_type == "category" && defined(slug.current)]{ "slug": slug.current }
`);

export const SEARCH_QUERY = defineQuery(`
  *[_type == "article" && defined(slug.current)
    && [title, summary, pt::text(body), tags[]] match $term]
  | score(
      boost(title match $term, 3),
      boost(tags[] match $term, 2),
      summary match $term,
      pt::text(body) match $term
    )
  | order(_score desc) [0...20] {
    _id,
    _score,
    title,
    "slug": slug.current,
    summary,
    "category": category->{ title, "slug": slug.current }
  }
`);

// Semantic search: ranks every article by meaning using Sanity Dataset Embeddings. It never filters, so it always
// returns the closest matches, even for unrelated queries.
export const SEMANTIC_SEARCH_QUERY = defineQuery(`
  *[_type == "article" && defined(slug.current)]
  | score(text::semanticSimilarity($q))
  | order(_score desc) [0...10] {
    _id,
    _score,
    title,
    "slug": slug.current,
    summary,
    "category": category->{ title, "slug": slug.current }
  }
`);

// Hybrid search: meaning plus BM25 keyword relevance in one score(). Keyword hits are halved so short titles don't
// swamp semantic matches. The copilot's search tool uses the same query.
export const HYBRID_SEARCH_QUERY = defineQuery(`
  *[_type == "article" && defined(slug.current)]
  | score(
      boost([title, summary, pt::text(body), tags[]] match text::query($q), 0.5),
      text::semanticSimilarity($q)
    )
  | order(_score desc) [0...10] {
    _id,
    _score,
    title,
    "slug": slug.current,
    summary,
    "category": category->{ title, "slug": slug.current }
  }
`);

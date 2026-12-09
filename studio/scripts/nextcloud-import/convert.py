"""Convert the Nextcloud user manual (reStructuredText, CC BY 3.0) into Sanity NDJSON for our article/category schema.

Usage: python convert.py <documentation repo root> <output.ndjson>
"""
import hashlib, json, re, subprocess, sys
from pathlib import Path

from docutils import nodes
from docutils.core import publish_doctree
from docutils.parsers.rst import Directive, directives, roles
from docutils.parsers.rst.directives.admonitions import BaseAdmonition

REPO = Path(sys.argv[1])
OUT = Path(sys.argv[2])
MANUAL = REPO / "user_manual"
BASE_URL = "https://docs.nextcloud.com/server/latest/user_manual/en/"
LICENSE_URL = "https://creativecommons.org/licenses/by/3.0/"
SPLIT_OVER = 12000  # characters: longer pages are split into one article per top-level section

# ---------------------------------------------------------------- Sphinx roles/directives docutils doesn't know

DOC_LINKS: list[str] = []  # :doc: targets seen while parsing the current file


def first_title(path):
    lines = path.read_text(encoding="utf-8").splitlines()
    for i in range(len(lines) - 1):
        t, u = lines[i].strip(), lines[i + 1].strip()
        if t and u and len(u) >= len(t) and set(u) <= set("=-~^*#+\"'`") and not t.startswith(".."):
            return t
    return None


DOC_TITLES = {p.stem: first_title(p) for p in (Path(sys.argv[1]) / "user_manual").rglob("*.rst") if "locale" not in p.parts}


def text_role(name, rawtext, text, lineno, inliner, options={}, content=[]):
    label = re.sub(r"\s*<[^>]+>$", "", text).strip()
    if name == "doc":
        m = re.search(r"<([^>]+)>$", text)
        target = (m.group(1) if m else text).strip()
        DOC_LINKS.append(target)
        if not m:
            label = DOC_TITLES.get(Path(target).stem) or label.split("/")[-1].replace("_", " ")
    if name == "menuselection":
        label = label.replace("-->", "→")
    node = nodes.literal(rawtext, label) if name in ("kbd", "file", "command", "code", "samp") else nodes.strong(rawtext, label) if name in ("guilabel", "menuselection") else nodes.Text(label)
    return [node], []


for r in ["doc", "ref", "kbd", "guilabel", "menuselection", "file", "command", "term", "abbr", "code", "samp", "envvar", "program", "option", "dfn", "download", "numref", "any", "mimetype"]:
    roles.register_local_role(r, text_role)


class Ignore(Directive):
    has_content = True
    optional_arguments = 10
    final_argument_whitespace = True
    option_spec = None

    def run(self):
        return []


class Passthrough(Directive):
    """Keep the content (tabs, only, rst-class containers…)."""
    has_content = True
    optional_arguments = 10
    final_argument_whitespace = True
    option_spec = None

    def run(self):
        node = nodes.container()
        if self.arguments and self.name in ("tab", "group-tab", "code-tab"):
            node += nodes.paragraph("", "", nodes.strong(text=" ".join(self.arguments)))
        self.state.nested_parse(self.content, self.content_offset, node)
        return [node]


class Version(Directive):
    has_content = True
    required_arguments = 1
    optional_arguments = 1
    final_argument_whitespace = True

    def run(self):
        words = {"versionadded": "New in version", "versionchanged": "Changed in version", "deprecated": "Deprecated since version"}
        p = nodes.paragraph("", "", nodes.emphasis(text=f"{words[self.name]} {self.arguments[0]}."))
        node = nodes.container("", p)
        if self.content:
            self.state.nested_parse(self.content, self.content_offset, node)
        return [node]


class SeeAlso(BaseAdmonition):
    node_class = nodes.note


class CodeBlock(Directive):
    has_content = True
    optional_arguments = 1
    option_spec = None

    def run(self):
        return [nodes.literal_block("\n".join(self.content), "\n".join(self.content))]


class Figure(Directive):
    """Drop images but keep a figure caption if there is one."""
    has_content = True
    required_arguments = 1
    final_argument_whitespace = True
    option_spec = None

    def run(self):
        if not self.content:
            return []
        node = nodes.container()
        self.state.nested_parse(self.content, self.content_offset, node)
        return [node]


for d in ["toctree", "image", "include", "contents", "raw", "index", "highlight", "literalinclude", "sectionauthor", "meta", "video", "youtube", "only-if"]:
    directives.register_directive(d, Ignore)
for d in ["tabs", "tab", "group-tab", "code-tab", "only", "rst-class", "container", "glossary", "centered", "hlist", "cssclass"]:
    directives.register_directive(d, Passthrough)
for d in ["versionadded", "versionchanged", "deprecated"]:
    directives.register_directive(d, Version)
directives.register_directive("seealso", SeeAlso)
directives.register_directive("code-block", CodeBlock)
directives.register_directive("sourcecode", CodeBlock)
directives.register_directive("figure", Figure)

SETTINGS = {"report_level": 5, "halt_level": 5, "warning_stream": False, "file_insertion_enabled": False, "raw_enabled": False}

# ---------------------------------------------------------------- doctree → Portable Text


def key(*parts):
    return hashlib.sha1("|".join(map(str, parts)).encode()).hexdigest()[:12]


class PT:
    def __init__(self, seed):
        self.blocks, self.seed, self.n = [], seed, 0

    def k(self):
        self.n += 1
        return key(self.seed, self.n)

    def spans(self, node, marks=(), defs=None):
        """Inline children of a node → (children, markDefs)."""
        out, defs = [], defs if defs is not None else []
        for child in node.children:
            if isinstance(child, nodes.Text):
                t = re.sub(r"\s+", " ", child.astext())
                if t:
                    out.append({"_type": "span", "_key": self.k(), "text": t, "marks": list(marks)})
            elif isinstance(child, nodes.strong):
                out += self.spans(child, (*marks, "strong"), defs)[0]
            elif isinstance(child, nodes.emphasis):
                out += self.spans(child, (*marks, "em"), defs)[0]
            elif isinstance(child, nodes.literal):
                out.append({"_type": "span", "_key": self.k(), "text": child.astext(), "marks": [*marks, "code"]})
            elif isinstance(child, nodes.reference) and child.get("refuri", "").startswith("http"):
                mk = self.k()
                defs.append({"_type": "link", "_key": mk, "href": child["refuri"]})
                out += self.spans(child, (*marks, mk), defs)[0]
            elif isinstance(child, (nodes.image, nodes.system_message, nodes.target, nodes.substitution_definition, nodes.problematic, nodes.footnote_reference)):
                continue
            elif isinstance(child, nodes.Element):
                out += self.spans(child, marks, defs)[0]
        return out, defs

    def add(self, children, defs, style="normal", list_item=None, level=None):
        # Trim and drop empty spans.
        if children:
            children[0]["text"] = children[0]["text"].lstrip()
            children[-1]["text"] = children[-1]["text"].rstrip()
        children = [c for c in children if c["text"]]
        if not children:
            return
        b = {"_type": "block", "_key": self.k(), "style": style, "markDefs": defs, "children": children}
        if list_item:
            b["listItem"], b["level"] = list_item, level
        self.blocks.append(b)

    def para(self, node, style="normal", list_item=None, level=None, prefix=None):
        children, defs = self.spans(node)
        if prefix:
            children.insert(0, {"_type": "span", "_key": self.k(), "text": prefix, "marks": ["strong"]})
        self.add(children, defs, style, list_item, level)

    def walk(self, node, depth=0, list_item=None, level=0, quote=False):
        for child in node.children:
            if isinstance(child, nodes.section):
                title = child.next_node(nodes.title)
                if title is not None:
                    self.para(title, "h2" if depth == 0 else "h3" if depth == 1 else "h4")
                self.walk(child, depth + 1)
            elif isinstance(child, nodes.title):
                continue
            elif isinstance(child, nodes.paragraph):
                if list_item:
                    self.para(child, list_item=list_item, level=level)
                    list_item = None  # later paragraphs in the same item become normal text
                else:
                    self.para(child, "blockquote" if quote else "normal")
            elif isinstance(child, (nodes.bullet_list, nodes.enumerated_list)):
                kind = "number" if isinstance(child, nodes.enumerated_list) else "bullet"
                for item in child.children:
                    self.walk(item, depth, kind, level + 1, quote)
            elif isinstance(child, nodes.definition_list):
                for item in child.children:
                    term = item.next_node(nodes.term)
                    if term is not None:
                        self.add(*self.spans(term, ("strong",)))
                    d = item.next_node(nodes.definition)
                    if d is not None:
                        self.walk(d, depth, None, level, quote)
            elif isinstance(child, nodes.Admonition):
                label = child.tagname.capitalize() if child.tagname != "admonition" else (child.next_node(nodes.title).astext() if child.next_node(nodes.title) else "Note")
                first = len(self.blocks)
                self.walk(child, depth, None, level, quote=True)
                if len(self.blocks) > first:
                    b = self.blocks[first]
                    b["children"].insert(0, {"_type": "span", "_key": self.k(), "text": f"{label}: ", "marks": ["strong"]})
                    for blk in self.blocks[first:]:
                        if not blk.get("listItem"):
                            blk["style"] = "blockquote"
            elif isinstance(child, nodes.literal_block):
                text = child.astext().rstrip()
                if text:
                    self.add([{"_type": "span", "_key": self.k(), "text": text, "marks": ["code"]}], [])
            elif isinstance(child, nodes.table):
                for row in child.findall(nodes.row):
                    cells = [re.sub(r"\s+", " ", e.astext()).strip() for e in row.findall(nodes.entry)]
                    if any(cells):
                        self.add([{"_type": "span", "_key": self.k(), "text": " | ".join(cells), "marks": []}], [], list_item="bullet", level=1)
            elif isinstance(child, (nodes.system_message, nodes.comment, nodes.target, nodes.substitution_definition, nodes.image, nodes.raw)):
                continue
            elif isinstance(child, nodes.Element):
                self.walk(child, depth, list_item, level, quote)


def plain(blocks):
    return "\n".join("".join(c["text"] for c in b["children"]) for b in blocks)


# ---------------------------------------------------------------- metadata

CATEGORIES = {
    "files": ("Files & sharing", "Upload, organise, share, version and restore your files, and connect external storage."),
    "desktop": ("Desktop & sync client", "Install and use the desktop client to keep files in sync on Windows, macOS and Linux."),
    "groupware": ("Calendar, contacts & mail", "Calendars, contacts, mail, teams and syncing them with your phone and other apps."),
    "talk": ("Chat & video calls", "Conversations, messages, calls, webinars and guests in Talk."),
    "collectives": ("Collectives & team wikis", "Build shared knowledge pages with your team."),
    "account": ("Account & security", "Your settings, two-factor authentication, sessions, accessibility and activity."),
    "apps": ("AI assistant & office", "The AI assistant and editing documents with the office desktop editors."),
}
TOP_LEVEL = {
    "user_2fa": "account", "session_management": "account", "userpreferences": "account", "universal_access": "account",
    "webinterface": "account", "activity": "account", "ai_assistant": "apps", "office_desktop_editors": "apps",
}
SKIP = {"index", "contents"}
KEYWORDS = [
    "sharing", "sync", "calendar", "contacts", "mail", "encryption", "two-factor", "password", "webdav", "android", "ios",
    "windows", "macos", "linux", "thunderbird", "guest", "video call", "chat", "quota", "versions", "trash", "tags", "external storage",
    "federation", "notifications", "mobile", "desktop client", "conflicts", "recording", "transcription", "bots", "webinar",
    "accessibility", "sessions", "app passwords", "ai", "teams", "out of office", "upload", "file drop", "markdown",
]


BASE_ALIAS = {
    "Accessing Nextcloud files using WebDAV": "WebDAV", "Using the Mail app": "Mail", "Using the Calendar app": "Calendar",
    "Advanced configuration": "Desktop client", "AI Assistant": "AI assistant",
}
AREA = {"desktop": "Desktop client", "talk": "Talk", "collectives": "Collectives", "files": "Files"}


def nice_title(title, base, cat):
    for long, short in BASE_ALIAS.items():
        if title.startswith(long + ":"):
            return short + title[len(long):]
    if len(title.split()) <= 2 and cat in AREA and AREA[cat].lower() not in title.lower():
        return f"{AREA[cat]}: {title}"
    return title


def slugify(s):
    s = re.sub(r"[^a-z0-9]+", "-", s.lower()).strip("-")
    return s[:80].strip("-")


def summary_of(blocks):
    for b in blocks:
        if b["style"] in ("normal", "blockquote") and not b.get("listItem"):
            t = "".join(c["text"] for c in b["children"]).strip()
            if len(t) > 40 and not t.lower().startswith(("note:", "warning:", "new in version", "changed in version")):
                if len(t) <= 280:
                    return t
                cut = t[:280]
                end = max(cut.rfind(". "), cut.rfind("! "), cut.rfind("? "))
                return cut[: end + 1] if end > 80 else cut.rsplit(" ", 1)[0] + "…"
    return None


def tags_of(title, text, cat):
    hay = f"{title}\n{text}".lower()
    found = [k for k in KEYWORDS if re.search(rf"\b{re.escape(k)}\b", hay)]
    # Rank by how often each keyword appears, title matches first.
    found.sort(key=lambda k: (k not in title.lower(), -hay.count(k)))
    return found[:5]


def git_date(path):
    out = subprocess.run(["git", "-C", str(REPO), "log", "-1", "--format=%cI", "--", str(path.relative_to(REPO))], capture_output=True, text=True).stdout.strip()
    return out or None


def attribution(seed, title, url):
    k = lambda n: key(seed, "attr", n)
    return [
        {"_type": "block", "_key": k(0), "style": "normal", "markDefs": [], "children": [{"_type": "span", "_key": k(1), "text": "—", "marks": []}]},
        {
            "_type": "block", "_key": k(2), "style": "normal",
            "markDefs": [{"_type": "link", "_key": k(3), "href": url}, {"_type": "link", "_key": k(4), "href": LICENSE_URL}],
            "children": [
                {"_type": "span", "_key": k(5), "text": "Adapted from “", "marks": ["em"]},
                {"_type": "span", "_key": k(6), "text": title, "marks": ["em", k(3)]},
                {"_type": "span", "_key": k(7), "text": "” in the Nextcloud User Manual, © Nextcloud contributors, licensed under ", "marks": ["em"]},
                {"_type": "span", "_key": k(8), "text": "CC BY 3.0", "marks": ["em", k(4)]},
                {"_type": "span", "_key": k(9), "text": ". Changes: converted to this site's format, images removed, long pages split into sections. This site is not affiliated with or endorsed by Nextcloud.", "marks": ["em"]},
            ],
        },
    ]


# ---------------------------------------------------------------- main

articles = []  # dicts with id, title, slug, category, blocks, source path stem, doc links, url, date
for path in sorted(MANUAL.rglob("*.rst")):
    rel = path.relative_to(MANUAL)
    if "locale" in rel.parts or "_templates" in rel.parts or path.stem in SKIP or path.stem.endswith("_index"):
        continue
    cat = rel.parts[0] if len(rel.parts) > 1 else TOP_LEVEL.get(path.stem)
    if cat not in CATEGORIES:
        continue
    DOC_LINKS.clear()
    tree = publish_doctree(path.read_text(encoding="utf-8").replace("|version|", "the current version"), source_path=str(path), settings_overrides=SETTINGS)
    links = list(DOC_LINKS)
    doc_title = tree.get("title") or (tree.next_node(nodes.title).astext() if tree.next_node(nodes.title) else path.stem.replace("_", " ").title())
    url = BASE_URL + str(rel.with_suffix(".html"))
    stem_id = str(rel.with_suffix("")).replace("/", "-")
    date = git_date(path)

    # docutils promotes a lone top-level section to the document title, so top-level sections are tree's direct sections.
    sections = [c for c in tree.children if isinstance(c, nodes.section)]
    size = len(path.read_text(encoding="utf-8"))
    if size > SPLIT_OVER and len(sections) >= 3:
        intro = PT(stem_id + ":intro")
        intro_node = nodes.container()
        intro_node.children = [c for c in tree.children if not isinstance(c, (nodes.section, nodes.title, nodes.subtitle))]
        intro.walk(intro_node)
        for sec in sections:
            stitle = sec.next_node(nodes.title).astext()
            pt = PT(stem_id + ":" + stitle)
            pt.walk(sec, depth=1)  # section's own subsections become h3
            blocks = pt.blocks
            if len(plain(blocks)) < 200:
                continue
            articles.append(dict(title=f"{doc_title}: {stitle}", base=doc_title, stem=stem_id, cat=cat, blocks=blocks, links=links,
                                 url=url + "#" + slugify(stitle), source_title=f"{doc_title} – {stitle}", date=date))
    else:
        pt = PT(stem_id)
        pt.walk(tree)
        if len(plain(pt.blocks)) < 300:
            continue
        articles.append(dict(title=doc_title, base=doc_title, stem=stem_id, cat=cat, blocks=pt.blocks, links=links, url=url,
                             source_title=doc_title, date=date))

# Clearer titles; drop a leading heading that just repeats the title
for a in articles:
    a["title"] = nice_title(a["title"], a["base"], a["cat"])
    b0 = a["blocks"][0] if a["blocks"] else None
    if b0 and b0["style"].startswith("h") and "".join(c["text"] for c in b0["children"]).strip().lower() in (a["base"].lower(), a["title"].lower(), a["title"].split(": ", 1)[-1].lower()):
        a["blocks"] = a["blocks"][1:]

# Unique slugs and ids
seen = set()
for a in articles:
    s = slugify(a["title"])
    while s in seen:
        s += "-2"
    seen.add(s)
    a["slug"], a["_id"] = s, "nc-article-" + s

# Related articles: pages this page links to with :doc:, then other sections of the same page, then same category.
by_stem = {}
for a in articles:
    by_stem.setdefault(a["stem"], []).append(a)
for a in articles:
    rel_ids = []
    for target in a["links"]:
        t = target.lstrip("/").replace("/", "-").removesuffix(".rst")
        cand = [x for stem, xs in by_stem.items() if stem.endswith(t) for x in xs]
        rel_ids += [x["_id"] for x in cand[:1]]
    rel_ids += [x["_id"] for x in by_stem[a["stem"]]]
    rel_ids += [x["_id"] for x in articles if x["cat"] == a["cat"]]
    a["related"] = [i for i in dict.fromkeys(rel_ids) if i != a["_id"]][:4]

with OUT.open("w") as f:
    for cslug, (title, desc) in CATEGORIES.items():
        f.write(json.dumps({"_id": f"nc-category-{cslug}", "_type": "category", "title": title, "slug": {"_type": "slug", "current": slugify(title)}, "description": desc}) + "\n")
    for a in articles:
        text = plain(a["blocks"])
        doc = {
            "_id": a["_id"], "_type": "article", "title": a["title"],
            "slug": {"_type": "slug", "current": a["slug"]},
            "category": {"_type": "reference", "_ref": f"nc-category-{a['cat']}"},
            "summary": summary_of(a["blocks"]),
            "body": a["blocks"] + attribution(a["_id"], a["source_title"], a["url"]),
            "tags": tags_of(a["title"], text, a["cat"]),
            "relatedArticles": [{"_type": "reference", "_ref": r, "_key": key(a["_id"], r)} for r in a["related"]],
            "publishedAt": a["date"],
        }
        f.write(json.dumps({k: v for k, v in doc.items() if v is not None}, ensure_ascii=False) + "\n")

from collections import Counter
print(f"{len(articles)} articles in {len(CATEGORIES)} categories")
print(Counter(CATEGORIES[a['cat']][0] for a in articles))
sizes = sorted(len(plain(a['blocks'])) for a in articles)
print("chars min/median/max:", sizes[0], sizes[len(sizes)//2], sizes[-1])

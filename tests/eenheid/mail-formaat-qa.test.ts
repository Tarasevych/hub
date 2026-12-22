import { checker } from './hulp/nep-google';
import { runMailFormatQa } from '../../src/mail-formaat-qa';

class NepStyle {
  fontWeight = '';
  fontStyle = '';
  textDecorationLine = '';
  textAlign = '';
  getPropertyValue() {
    return '';
  }
}

class NepText {
  nodeType = 3;
  nodeValue: string;
  constructor(value: string) {
    this.nodeValue = value;
  }
  remove() {}
  replaceWith() {}
}

class NepHtmlElement {
  nodeType = 1;
  tagName: string;
  childNodes: Array<NepHtmlElement | NepText> = [];
  attributes: Array<{ name: string; value: string }> = [];
  style = new NepStyle();
  constructor(tagName: string) {
    this.tagName = tagName.toUpperCase();
  }
  get firstChild() {
    return this.childNodes[0] || null;
  }
  get children() {
    return this.childNodes.filter((n): n is NepHtmlElement => n instanceof NepHtmlElement);
  }
  getAttribute(name: string) {
    return this.attributes.find((a) => a.name.toLowerCase() === name.toLowerCase())?.value ?? null;
  }
  setAttribute(name: string, value: string) {
    this.removeAttribute(name);
    this.attributes.push({ name, value });
  }
  removeAttribute(name: string) {
    this.attributes = this.attributes.filter((a) => a.name.toLowerCase() !== name.toLowerCase());
  }
  querySelectorAll() {
    return [];
  }
  remove() {}
  replaceWith() {}
}

function parseMiniHtml(html: string): NepHtmlElement {
  const root = new NepHtmlElement('TEMPLATE');
  const stack: NepHtmlElement[] = [root];
  const tokenRe = /<\/?([A-Za-z][A-Za-z0-9]*)[^>]*>|([^<]+)/g;
  let m: RegExpExecArray | null;
  while ((m = tokenRe.exec(html))) {
    const parent = stack[stack.length - 1];
    if (m[2] !== undefined) {
      parent.childNodes.push(new NepText(m[2]));
    } else if (m[0].startsWith('</')) {
      if (stack.length > 1) stack.pop();
    } else {
      const el = new NepHtmlElement(m[1]);
      parent.childNodes.push(el);
      if (!m[0].endsWith('/>') && !/^(BR|HR|IMG)$/i.test(m[1])) {
        stack.push(el);
      }
    }
  }
  return root;
}

function serializeMiniHtml(nodes: Array<NepHtmlElement | NepText>): string {
  return nodes
    .map((n) => (n instanceof NepText ? n.nodeValue : `<${n.tagName.toLowerCase()}>${serializeMiniHtml(n.childNodes)}</${n.tagName.toLowerCase()}>`))
    .join('');
}

/** Мінімальна заміна браузерного DOMParser/XMLSerializer/template для Node-тесту без jsdom. */
function installeerBrowserDom(): () => void {
  const g = globalThis as Record<string, unknown>;
  const vorige = {
    DOMParser: g.DOMParser,
    XMLSerializer: g.XMLSerializer,
    Node: g.Node,
    HTMLElement: g.HTMLElement,
    document: g.document,
    location: g.location,
  };

  g.Node = { TEXT_NODE: 3 };
  g.HTMLElement = NepHtmlElement;
  g.location = vorige.location || { href: 'https://hub.tarasevych.com/' };
  g.XMLSerializer = class {
    serializeToString(node: { raw?: string }) {
      return node?.raw || '';
    }
  };
  g.document = {
    createElement(tag: string) {
      let contentRoot = new NepHtmlElement('TEMPLATE');
      return {
        tagName: tag.toUpperCase(),
        get content() {
          return contentRoot;
        },
        set innerHTML(raw: string) {
          contentRoot = parseMiniHtml(raw);
        },
        get innerHTML() {
          return serializeMiniHtml(contentRoot.childNodes);
        },
      };
    },
    createDocumentFragment() {
      const items: Array<NepHtmlElement | NepText> = [];
      return {
        append(node: NepHtmlElement | NepText) {
          items.push(node);
        },
      };
    },
  };
  g.DOMParser = class {
    parseFromString(xml: string) {
      const clean = xml.replace(/<\?[\s\S]*?\?>/g, '').trim();
      const tagMatch = clean.match(/^<([A-Za-z_][\w:.-]*)([^>]*)>/);
      if (!tagMatch) {
        return {
          querySelector: (sel: string) => (sel === 'parsererror' ? {} : null),
          getElementsByTagNameNS: () => [],
          documentElement: { localName: '', namespaceURI: '', hasAttribute: () => false },
        };
      }
      const rawName = tagMatch[1];
      const attrs = tagMatch[2] || '';
      const localName = rawName.includes(':') ? rawName.split(':').pop() || rawName : rawName;
      const nsMatch = attrs.match(/\bxmlns(?::[\w-]+)?=["']([^"']+)["']/i);
      const findByTag = (name: string) => {
        const esc = name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
        const re = new RegExp(`<${esc}\\b[^>]*>`, 'gi');
        return Array.from(clean.matchAll(re)).map((m) => ({
          raw: m[0],
          localName: name,
          textContent: '',
          attributes: [] as Array<{ name: string; value: string }>,
          getAttribute: () => '',
          removeAttribute: () => {},
          remove: () => {},
        }));
      };
      return {
        raw: clean,
        querySelector(sel: string) {
          if (sel === 'parsererror') return null;
          const names = sel.split(',').map((s) => s.trim()).filter(Boolean);
          for (const name of names) {
            const list = findByTag(name);
            if (list.length) return list[0];
          }
          return null;
        },
        querySelectorAll(sel: string) {
          if (sel === '*') return findByTag('[A-Za-z_][\\w:.-]*');
          return sel.split(',').map((s) => s.trim()).filter(Boolean).flatMap(findByTag);
        },
        getElementsByTagNameNS(_ns: string, local: string) {
          const esc = local.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
          const re = new RegExp(
            `<(?:[A-Za-z_][\\w-]*:)?${esc}\\b[^>]*(?:/>|>[\\s\\S]*?</(?:[A-Za-z_][\\w-]*:)?${esc}>)`,
            'gi',
          );
          return Array.from(clean.matchAll(re)).map((m) => ({ raw: m[0] }));
        },
        documentElement: {
          localName,
          namespaceURI: nsMatch ? nsMatch[1] : '',
          hasAttribute: (attr: string) => new RegExp(`(?:^|\\s)${attr}=`, 'i').test(attrs),
        },
      };
    }
  };

  return () => {
    for (const [k, v] of Object.entries(vorige)) {
      if (v === undefined) delete g[k];
      else g[k] = v;
    }
  };
}

export async function main(): Promise<number> {
  const { check, einde } = checker('mail-formaat-qa');
  const herstel = installeerBrowserDom();
  let resultaten;
  try {
    resultaten = await runMailFormatQa();
  } finally {
    herstel();
  }
  check(
    'runMailFormatQa виконує повний набір (>= 32) перевірок поштових форматів',
    resultaten.length >= 32,
    `aantal=${resultaten.length}`,
  );
  for (const r of resultaten) {
    check(`формат ${r.id}: ${r.detail}`, r.passed, r.detail);
  }
  return einde();
}

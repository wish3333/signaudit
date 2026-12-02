/* A very small DOM, enough to run app.js headless in quickjs.
 * It implements only what the site uses: id/class/attribute lookup, text and
 * innerHTML assignment, form values, event listeners, and local storage.
 * tests/dom_smoke.py feeds it a tree parsed from the real HTML files.
 */
(function (root) {
  'use strict';

  var byId = {};

  function decode(s) {
    return s.replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>')
      .replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&mdash;/g, '\u2014');
  }

  function stripTags(html) {
    return decode(String(html).replace(/<[^>]*>/g, ''));
  }

  function Element(tag, attrs, parent) {
    this.tagName = (tag || 'div').toUpperCase();
    this.tag = tag;
    this._attrs = attrs || {};
    this.children = [];
    this.parentNode = parent || null;
    this._text = '';
    this._listeners = {};
    this.style = {};
    this.className = this._attrs['class'] || '';
    this.hidden = Object.prototype.hasOwnProperty.call(this._attrs, 'hidden');
    this.disabled = false;
    this.id = this._attrs.id || '';
    if (this.id) byId[this.id] = this;
    if (this.tag === 'input') this.value = this._attrs.value || '';
    if (this.tag === 'textarea') this.value = this._attrs.value || '';
    if (this.tag === 'select') {
      this.value = '';
      this._selectPending = true;
    }
  }

  Element.prototype.getAttribute = function (n) {
    if (n === 'class') return this.className;
    return Object.prototype.hasOwnProperty.call(this._attrs, n) ? this._attrs[n] : null;
  };
  Element.prototype.setAttribute = function (n, v) {
    if (n === 'id') { this.id = v; byId[v] = this; return; }
    if (n === 'class') { this.className = v; return; }
    this._attrs[n] = String(v);
  };
  Element.prototype.removeAttribute = function (n) { delete this._attrs[n]; };
  Element.prototype.hasAttribute = function (n) {
    return n === 'class' ? !!this.className : Object.prototype.hasOwnProperty.call(this._attrs, n);
  };
  Element.prototype.addEventListener = function (type, fn) {
    (this._listeners[type] = this._listeners[type] || []).push(fn);
  };
  Element.prototype.removeEventListener = function () {};
  Element.prototype.fire = function (type) {
    (this._listeners[type] || []).forEach(function (fn) { fn({ preventDefault: function () {}, target: this }); });
  };
  Element.prototype.appendChild = function (child) {
    child.parentNode = this;
    this.children.push(child);
    return child;
  };
  Element.prototype.remove = function () {
    if (!this.parentNode) return;
    var i = this.parentNode.children.indexOf(this);
    if (i >= 0) this.parentNode.children.splice(i, 1);
  };
  Element.prototype.removeChild = function (child) {
    var i = this.children.indexOf(child);
    if (i >= 0) this.children.splice(i, 1);
    return child;
  };
  Element.prototype.click = function () { this.fire('click'); };
  Element.prototype.scrollIntoView = function () { this._scrolled = true; };
  Element.prototype.focus = function () {};

  Object.defineProperty(Element.prototype, 'textContent', {
    get: function () {
      var out = this._text;
      for (var i = 0; i < this.children.length; i++) {
        var c = this.children[i];
        out += c.textContent != null ? c.textContent : (c.text || '');
      }
      return out;
    },
    set: function (v) {
      this.children = [];
      this._text = v == null ? '' : String(v);
    }
  });

  /* innerHTML is parsed into real elements, so handlers attached to nodes the
   * page builds at runtime (a tracker row, an empty-state button) behave the
   * way they do in a browser. Supports the simple markup this site generates. */
  function parseHTML(html, parent) {
    var sep = /(<!--[\s\S]*?-->|<\/?[a-zA-Z][^>]*>)/;
    var stack = [parent];
    var parts = String(html).split(sep);
    for (var i = 0; i < parts.length; i++) {
      var tok = parts[i];
      if (!tok) continue;
      if (tok.indexOf('<!--') === 0) continue;
      if (tok.charAt(0) === '<' && tok.charAt(1) === '/') {
        if (stack.length > 1) stack.pop();
        continue;
      }
      if (tok.charAt(0) === '<') {
        var m = /^<([a-zA-Z0-9]+)([^>]*?)(\/?)>$/.exec(tok);
        if (!m) continue;
        var tag = m[1].toLowerCase();
        var attrs = {};
        m[2].replace(/([a-zA-Z_:][-a-zA-Z0-9_:.]*)(?:=("([^"]*)"|'([^']*)'))?/g, function (_, n, __, dq, sq) {
          attrs[n] = dq !== undefined ? dq : (sq !== undefined ? sq : '');
        });
        var child = new Element(tag, attrs, stack[stack.length - 1]);
        stack[stack.length - 1].children.push(child);
        if (!m[3] && VOID_TAGS.indexOf(tag) === -1) stack.push(child);
        continue;
      }
      stack[stack.length - 1].children.push({ tag: null, text: decode(tok), children: [], parentNode: stack[stack.length - 1] });
    }
    fixSelectsDeep(parent);
  }

  var VOID_TAGS = ['br', 'img', 'input', 'hr', 'meta', 'link', 'source'];

  function fixSelectsDeep(node) {
    if (node.tag === 'select') {
      var opts = descendants(node, []).filter(function (c) { return c.tag === 'option'; });
      var chosen = opts.filter(function (o) { return o.hasAttribute('selected'); })[0] || opts[0];
      if (chosen) node.value = chosen.getAttribute('value') || '';
    }
    if (node.children) node.children.forEach(function (c) { if (c.tag) fixSelectsDeep(c); });
  }

  Object.defineProperty(Element.prototype, 'innerHTML', {
    get: function () { return this._html != null ? this._html : this.textContent; },
    set: function (v) {
      this._html = String(v) || null;
      this.children = [];
      this._text = '';
      parseHTML(v, this);
      if (this.tag === 'select' && !this.value) {
        var m = /value="([^"]*)"/.exec(String(v));
        if (m) this.value = m[1];
      }
    }
  });

  Element.prototype.matches = function (sel) {
    if (sel.charAt(0) === '#') return this.id === sel.slice(1);
    if (sel.charAt(0) === '.') return (' ' + this.className + ' ').indexOf(' ' + sel.slice(1) + ' ') >= 0;
    if (sel.charAt(0) === '[') {
      var name = sel.slice(1, -1).split('=')[0];
      return this.hasAttribute(name);
    }
    return this.tag === sel.toLowerCase();
  };

  function descendants(node, out) {
    if (!node.children) return out;
    for (var i = 0; i < node.children.length; i++) {
      var child = node.children[i];
      if (!child.tag) continue; // text node
      out.push(child);
      descendants(child, out);
    }
    return out;
  }

  Element.prototype.querySelectorAll = function (sel) {
    var parts = String(sel).split(',').map(function (s) { return s.trim(); });
    var all = descendants(this, []);
    return all.filter(function (el) {
      return parts.some(function (p) { return el.matches(p); });
    });
  };
  Element.prototype.querySelector = function (sel) {
    if (String(sel).charAt(0) === '#') {
      // id lookup is document-wide, as in a browser
      return byId[sel.slice(1)] || null;
    }
    var list = this.querySelectorAll(sel);
    return list.length ? list[0] : null;
  };

  function parse(node, parent) {
    var el = new Element(node.tag, node.attrs || {}, parent);
    if (node.text) el._text = node.text;
    (node.children || []).forEach(function (child) {
      el.appendChild(child.tag ? parse(child, el) : textNode(child.text, el));
    });
    return el;
  }

  function textNode(text, parent) {
    var n = { tag: null, text: text, parentNode: parent };
    return n;
  }

  // Resolve the selected option once the tree exists.
  function fixSelects(node) {
    if (node.tag === 'select') {
      var opts = descendants(node, []).filter(function (c) { return c.tag === 'option'; });
      var chosen = opts.filter(function (o) { return o.hasAttribute('selected'); })[0] || opts[0];
      if (chosen) node.value = chosen.getAttribute('value') || '';
    }
    node.children.forEach(function (c) { if (c.tag) fixSelects(c); });
  }

  var document = {
    _listeners: {},
    body: null,
    documentElement: null,
    createElement: function (tag) { return new Element(tag, {}, null); },
    addEventListener: function (type, fn) { (document._listeners[type] = document._listeners[type] || []).push(fn); },
    querySelector: function (sel) {
      if (sel.charAt(0) === '#') return byId[sel.slice(1)] || null;
      return document.body ? document.body.querySelector(sel) : null;
    },
    querySelectorAll: function (sel) { return document.body ? document.body.querySelectorAll(sel) : []; },
    getElementById: function (id) { return byId[id] || null; },
    fire: function (type) { (document._listeners[type] || []).forEach(function (fn) { fn({}); }); }
  };

  root.__buildDOM = function (tree) {
    byId = {};
    document.body = parse(tree, null);
    document.documentElement = document.body;
    fixSelects(document.body);
    return true;
  };
  root.document = document;
  root.window = root;
  root.confirm = function () { return true; };
  root.alert = function () {};
  root.setTimeout = root.setTimeout || function (fn) { fn(); };
  root.__byId = function (id) { return byId[id] || null; };

  var store = root.__seedStorage ? JSON.parse(root.__seedStorage) : {};
  root.__dumpStorage = function () { return JSON.stringify(store); };
  root.localStorage = {
    getItem: function (k) { return Object.prototype.hasOwnProperty.call(store, k) ? store[k] : null; },
    setItem: function (k, v) { store[k] = String(v); },
    removeItem: function (k) { delete store[k]; },
    clear: function () { store = {}; }
  };
  root.Blob = function (parts) { this.parts = parts; };
  root.URL = {
    createObjectURL: function () { return 'blob:test'; },
    revokeObjectURL: function () {}
  };
})(typeof window !== 'undefined' ? window : globalThis);

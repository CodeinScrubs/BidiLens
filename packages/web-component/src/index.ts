import { analyzeText, needsBidiIntervention, planNestedIsolation, type NestedIsolation } from '@bidilens/core';

// Keep importing the package safe in SSR/Node environments. Browser custom
// element registration still uses the real HTMLElement constructor below.
const HTMLElementBase: typeof HTMLElement = typeof globalThis.HTMLElement === 'undefined'
  ? class {} as unknown as typeof HTMLElement
  : globalThis.HTMLElement;

export class BidiMessageElement extends HTMLElementBase {
  static observedAttributes = ['text', 'intervention'];
  #initialContent: string | null = null;
  #initialChildren: Node[] | null = null;
  #contentOwned = false;
  #presentationOwned = false;
  #restoreDir: string | null = null;
  #restoreMarker: string | null = null;
  #lastAppliedDir: string | null = null;
  #lastAppliedMarker: string | null = null;

  #captureAuthorContent(): void {
    this.#initialContent = this.textContent ?? '';
    // Retain actual detached nodes: cloning discards listeners and live state.
    this.#initialChildren = [...this.childNodes];
  }

  connectedCallback(): void {
    if (!this.#contentOwned) this.#captureAuthorContent();
    this.render();
  }

  attributeChangedCallback(name: string, oldValue: string | null, newValue: string | null): void {
    // While detached, children can still be added. They are read on connection.
    if (name === 'text' && oldValue === null && newValue !== null && !this.#contentOwned && this.isConnected) {
      this.#captureAuthorContent();
    }
    if (this.isConnected) this.render();
  }

  get text(): string {
    const explicit = this.getAttribute('text');
    if (explicit !== null) return explicit;
    if (!this.#contentOwned) return this.textContent ?? '';
    return this.#initialContent ?? '';
  }

  set text(value: string) {
    this.setAttribute('text', value);
  }

  #reconcileAuthorPresentation(): void {
    if (!this.#presentationOwned) return;
    const currentDir = this.getAttribute('dir');
    const currentMarker = this.getAttribute('data-bidilens-block');
    if (currentDir !== this.#lastAppliedDir) this.#restoreDir = currentDir;
    if (currentMarker !== this.#lastAppliedMarker) this.#restoreMarker = currentMarker;
  }

  #claimPresentation(): void {
    if (this.#presentationOwned) {
      this.#reconcileAuthorPresentation();
      return;
    }
    this.#restoreDir = this.getAttribute('dir');
    this.#restoreMarker = this.getAttribute('data-bidilens-block');
    this.#presentationOwned = true;
  }

  #releasePresentation(): void {
    if (!this.#presentationOwned) return;
    this.#reconcileAuthorPresentation();
    if (this.#restoreDir === null) this.removeAttribute('dir');
    else this.setAttribute('dir', this.#restoreDir);
    if (this.#restoreMarker === null) this.removeAttribute('data-bidilens-block');
    else this.setAttribute('data-bidilens-block', this.#restoreMarker);
    this.#presentationOwned = false;
    this.#lastAppliedDir = null;
    this.#lastAppliedMarker = null;
  }

  #renderPassThrough(source: string): void {
    this.#releasePresentation();
    if (this.hasAttribute('text')) {
      this.replaceChildren(this.ownerDocument.createTextNode(source));
      this.#contentOwned = true;
    } else if (this.#contentOwned) {
      this.replaceChildren(...(this.#initialChildren ?? []));
      this.#contentOwned = false;
    }
  }

  #renderIsolations(source: string, isolations: readonly NestedIsolation[]): DocumentFragment {
    const fragment = this.ownerDocument.createDocumentFragment();
    let cursor = 0;
    for (const isolation of isolations) {
      fragment.append(this.ownerDocument.createTextNode(source.slice(cursor, isolation.start)));
      const element = this.ownerDocument.createElement(isolation.kind === 'code' ? 'code' : 'bdi');
      element.dir = isolation.direction;
      element.dataset.bidilensIsolate = '';
      element.dataset.bidilensKind = isolation.kind;
      if (isolation.kind === 'code') element.dataset.bidilensCode = '';
      element.append(this.#renderIsolations(isolation.text, isolation.children));
      fragment.append(element);
      cursor = isolation.end;
    }
    fragment.append(this.ownerDocument.createTextNode(source.slice(cursor)));
    return fragment;
  }

  render(): void {
    if (!this.hasAttribute('text') && !this.#contentOwned) this.#captureAuthorContent();
    const source = this.text;
    const directionalParent = this.parentElement?.closest('[dir]');
    const computed = this.parentElement && this.ownerDocument.defaultView
      ?.getComputedStyle(this.parentElement).direction;
    const parentDirection = computed === 'ltr' || computed === 'rtl'
      ? computed
      : directionalParent?.getAttribute('dir')?.toLowerCase() === 'rtl' ? 'rtl' : 'ltr';
    const intervention = this.getAttribute('intervention') === 'always' ? 'always' : 'auto';
    if (!needsBidiIntervention(source, {
      intervention,
      inheritedDirection: parentDirection
    })) {
      this.#renderPassThrough(source);
      return;
    }
    const analysis = analyzeText(source, { fallback: parentDirection });
    const direction = analysis.direction === 'neutral' ? parentDirection : analysis.direction;
    const fragment = this.#renderIsolations(source, planNestedIsolation(source, direction, { intervention }));
    this.#claimPresentation();
    this.dir = direction;
    this.dataset.bidilensBlock = '';
    this.#lastAppliedDir = this.getAttribute('dir');
    this.#lastAppliedMarker = this.getAttribute('data-bidilens-block');
    this.replaceChildren(fragment);
    this.#contentOwned = true;
  }
}

export function defineBidiMessageElement(registry: CustomElementRegistry = globalThis.customElements): void {
  if (!registry || registry.get('bidi-message')) return;
  registry.define('bidi-message', BidiMessageElement);
}

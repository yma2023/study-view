declare const showdown: {
  Converter: new (options?: Record<string, unknown>) => {
    makeHtml(markdown: string): string;
    makeMarkdown(html: string, document: Document): string;
  };
};
export default showdown;

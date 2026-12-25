/**
 * VerbalCommandParser: Parses spoken or typed natural-language instructions
 * into structured PDF editing actions (word/sentence edits, form filling,
 * signing, highlighting, and navigation).
 */
window.VerbalCommandParser = (() => {
  function cleanQuotes(str) {
    return (str || "")
      .trim()
      .replace(/^["'“”‘’]+|["'“”‘’]+$/g, "")
      .trim();
  }

  function extractPageModifier(raw) {
    let pageIndex = null;
    const stripped = raw
      .replace(/\s+(?:on|at|in)\s+page\s+(\d+)\s*$/i, (_, p) => {
        pageIndex = Math.max(0, parseInt(p, 10) - 1);
        return "";
      })
      .trim();
    return { text: stripped, pageIndex };
  }

  function parse(rawInput, { fromSpeech = false } = {}) {
    if (!rawInput || !rawInput.trim()) {
      return { type: "empty" };
    }

    let cleaned = rawInput
      .trim()
      .replace(/[“”]/g, '"')
      .replace(/[‘’]/g, "'");

    // Spoken transcripts often include trailing punctuation like "." or "!"
    if (fromSpeech || !/["']\s*$/.test(cleaned)) {
      cleaned = cleaned.replace(/[.!?。！？]+$/g, "").trim();
    }

    const { text, pageIndex } = extractPageModifier(cleaned);
    const lower = text.toLowerCase();

    // 1. Simple single-intent commands
    if (/^(undo|undo last|revert)$/.test(lower)) return { type: "undo" };
    if (/^(redo|redo last)$/.test(lower)) return { type: "redo" };
    if (/^(export|export pdf|download|download pdf|save pdf)$/.test(lower)) {
      return { type: "export" };
    }
    if (/^(next page|page next)$/.test(lower)) return { type: "next_page" };
    if (/^(prev|previous page|prev page|back page)$/.test(lower)) {
      return { type: "prev_page" };
    }
    if (/^(zoom in|bigger)$/.test(lower)) return { type: "zoom_in" };
    if (/^(zoom out|smaller)$/.test(lower)) return { type: "zoom_out" };
    if (/^(add date|date|insert date|stamp date|today'?s date)$/.test(lower)) {
      return { type: "add_date" };
    }
    if (/^(check format|audit format|vmock check|format check)$/.test(lower)) {
      return { type: "check_format" };
    }
    if (/^(fix format|fix formatting|auto fix format|normalize spacing)$/.test(lower)) {
      return { type: "fix_format" };
    }
    if (/^(sign|add signature|open signature|create signature)$/.test(lower)) {
      return { type: "sign", name: null };
    }

    // Go to page N
    let m = text.match(/^(?:go\s+to\s+|jump\s+to\s+)?page\s+(\d+)$/i);
    if (m) {
      return { type: "goto_page", pageIndex: Math.max(0, parseInt(m[1], 10) - 1) };
    }

    // Unify document font: unify font to Arial / Times / Courier
    m = text.match(/^(?:unify|normalize|set\s+all)\s+(?:document\s+)?fonts?(?:\s+to|\s+as)?\s+(arial|helvetica|times|times\s+roman|courier)$/i);
    if (m) {
      const rawF = m[1].toLowerCase();
      const font = rawF.includes("times") ? "times" : rawF.includes("courier") ? "courier" : "helvetica";
      return { type: "unify_font", font };
    }

    // 2. Sign as "Name"
    m = text.match(/^(?:sign\s+(?:as|with|name)?|signature\s+(?:as|for)?)\s+(.+)$/i);
    if (m) {
      return { type: "sign", name: cleanQuotes(m[1]) };
    }

    // 3. Replace / Change words or sentences
    // Quoted form: replace "old" with "new"
    m = text.match(
      /^(?:replace|change|substitute|swap|fix|update)\s+"([^"]+)"\s+(?:with|to|into|for|by)\s+"([^"]*)"$/i
    );
    if (m) {
      return {
        type: "replace",
        find: m[1],
        replace: m[2],
        pageIndex,
      };
    }

    // Unquoted spoken form: replace old phrase with new phrase / change X to Y
    m = text.match(
      /^(?:replace|change|substitute|swap|fix|update)\s+(.+?)\s+(?:with|to|into)\s+(.+)$/i
    );
    if (m) {
      return {
        type: "replace",
        find: cleanQuotes(m[1]),
        replace: cleanQuotes(m[2]),
        pageIndex,
      };
    }

    // 4. Insert text before/after anchor
    m = text.match(
      /^(?:insert|add)\s+"([^"]+)"\s+(before|after)\s+"([^"]+)"$/i
    );
    if (m) {
      return {
        type: "insert_around",
        insertText: m[1],
        position: m[2].toLowerCase(),
        anchor: m[3],
        pageIndex,
      };
    }
    m = text.match(
      /^(?:insert|add)\s+(.+?)\s+(before|after)\s+(.+)$/i
    );
    if (m) {
      return {
        type: "insert_around",
        insertText: cleanQuotes(m[1]),
        position: m[2].toLowerCase(),
        anchor: cleanQuotes(m[3]),
        pageIndex,
      };
    }

    // 5. Delete / Remove / Erase words or sentences
    m = text.match(/^(?:delete|remove|erase|clear\s+text)\s+(.+)$/i);
    if (m) {
      return {
        type: "delete_text",
        find: cleanQuotes(m[1]),
        pageIndex,
      };
    }

    // 6. Highlight phrase
    m = text.match(/^(?:highlight|mark)\s+(.+)$/i);
    if (m) {
      return {
        type: "highlight",
        find: cleanQuotes(m[1]),
        pageIndex,
      };
    }

    // 7. Form Filling: fill "Field" with "Value" / set "Field" to "Value"
    m = text.match(
      /^(?:fill|set|enter|write)\s+(?:field\s+)?"([^"]+)"\s+(?:with|to|as|=)\s+"([^"]*)"$/i
    );
    if (m) {
      return { type: "fill_field", field: m[1], value: m[2] };
    }
    m = text.match(
      /^(?:fill|set|enter|write)\s+(?:field\s+)?(.+?)\s+(?:with|to|as|=)\s+(.+)$/i
    );
    if (m) {
      return {
        type: "fill_field",
        field: cleanQuotes(m[1]),
        value: cleanQuotes(m[2]),
      };
    }

    // Alternate: type "Value" in/into "Field"
    m = text.match(
      /^(?:type|put)\s+"([^"]*)"\s+(?:in|into|for)\s+(?:field\s+)?"([^"]+)"$/i
    );
    if (m) {
      return { type: "fill_field", field: m[2], value: m[1] };
    }
    m = text.match(
      /^(?:type|put)\s+(.+?)\s+(?:in|into|for)\s+(?:field\s+)?(.+)$/i
    );
    if (m) {
      return { type: "fill_field", field: cleanQuotes(m[2]), value: cleanQuotes(m[1]) };
    }

    // Dropdown: select "Option" in "Field"
    m = text.match(
      /^(?:select|choose|pick)\s+"([^"]+)"\s+(?:in|from|for)\s+"([^"]+)"$/i
    );
    if (m) {
      return { type: "fill_field", field: m[2], value: m[1] };
    }
    m = text.match(/^(?:select|choose|pick)\s+(.+?)\s+(?:in|from|for)\s+(.+)$/i);
    if (m) {
      return {
        type: "fill_field",
        field: cleanQuotes(m[2]),
        value: cleanQuotes(m[1]),
      };
    }

    // Checkboxes: check "Field" / uncheck "Field"
    m = text.match(/^(check|tick|select\s+checkbox|uncheck|untick|deselect)\s+(.+)$/i);
    if (m) {
      const verb = m[1].toLowerCase();
      const checked = !(verb.startsWith("un") || verb.startsWith("de"));
      return {
        type: "check_field",
        field: cleanQuotes(m[2]),
        checked,
      };
    }

    return { type: "unknown", raw: rawInput };
  }

  return { parse };
})();

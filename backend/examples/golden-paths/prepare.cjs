// Offline only. Bind the template's one-based block slots to the reviewed tenant workflow.
const templates = {
  payment_request: require("./payment_request.json"),
  travel_expense: require("./travel_expense.json"),
  purchase_request: require("./purchase_request.json"),
};

function prepare(code, ids) {
  if (!Object.hasOwn(templates, code)) throw new Error("Unknown template");
  const template = structuredClone(templates[code]);
  if (ids.length !== template.blocks.length || new Set(ids).size !== ids.length ||
      ids.some(id => !Number.isSafeInteger(id) || id < 1)) {
    throw new Error("Provide distinct positive block IDs in this order: " + template.blocks.join(", "));
  }
  function bind(actions) {
    for (const action of actions) {
      if (action.kind === "BLOCK") {
        const id = ids[action.source_block_id - 1];
        if (!id) throw new Error("Unbound block slot");
        action.source_block_id = id;
      } else {
        bind(action.if_yes);
        bind(action.if_no);
      }
    }
  }
  bind(template.plan.actions);
  return template;
}

module.exports = { prepare };
if (require.main === module) {
  const [, , code, ...args] = process.argv;
  console.log(JSON.stringify(prepare(code, args.map(Number)), null, 2));
}

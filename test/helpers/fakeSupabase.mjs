// Small fake of the Supabase query builder + RPC surface used by route
// handlers. Tests set handlers keyed by "table:operation" and rpc functions.
// Every query and RPC call is recorded in `client.calls`.

export function createFakeSupabase({ handlers = {}, rpc = {} } = {}) {
  const calls = []

  const execute = (state) => {
    calls.push({
      type: 'query',
      table: state.table,
      op: state.op,
      payload: state.payload,
      filters: state.filters,
      orders: state.orders,
      limit: state.limit,
      single: state.single,
      select: state.select,
      upsertOptions: state.upsertOptions,
    })
    const handler = handlers[`${state.table}:${state.op}`]
      ?? handlers[state.table]
      ?? handlers.default
    if (typeof handler === 'function') return handler(state)
    if (handler && typeof handler === 'object') return handler
    return { data: null, error: null }
  }

  const makeQuery = (table, initialOp = 'select') => {
    const state = {
      table,
      op: initialOp,
      payload: undefined,
      filters: [],
      orders: [],
      limit: null,
      single: null,
      select: null,
      upsertOptions: undefined,
    }
    const query = {
      select(...args) {
        state.select = args.length ? args : true
        return query
      },
      insert(value) {
        state.op = 'insert'
        state.payload = value
        return query
      },
      upsert(value, options) {
        state.op = 'upsert'
        state.payload = value
        state.upsertOptions = options
        return query
      },
      update(value) {
        state.op = 'update'
        state.payload = value
        return query
      },
      delete() {
        state.op = 'delete'
        return query
      },
      eq(column, value) {
        state.filters.push([column, value])
        return query
      },
      order(column, options) {
        state.orders.push([column, options])
        return query
      },
      limit(value) {
        state.limit = value
        return query
      },
      maybeSingle() {
        state.single = 'maybe'
        return query
      },
      single() {
        state.single = 'single'
        return query
      },
      then(resolve, reject) {
        return Promise.resolve()
          .then(() => execute(state))
          .then(resolve, reject)
      },
    }
    return query
  }

  const client = {
    calls,
    from(table) {
      return {
        select: (...args) => makeQuery(table, 'select').select(...args),
        insert: (value) => makeQuery(table, 'select').insert(value),
        upsert: (value, options) => makeQuery(table, 'select').upsert(value, options),
        update: (value) => makeQuery(table, 'select').update(value),
        delete: () => makeQuery(table, 'select').delete(),
      }
    },
    rpc(name, args) {
      calls.push({ type: 'rpc', name, args })
      const handler = rpc[name] ?? handlers[`rpc:${name}`]
      if (typeof handler === 'function') {
        return Promise.resolve()
          .then(() => handler(args))
          .then((value) => value ?? { data: null, error: null })
      }
      return Promise.resolve({ data: null, error: null })
    },
  }

  return client
}

export function queryCalls(client, table, op) {
  return client.calls.filter((call) => call.type === 'query' && call.table === table && (!op || call.op === op))
}

export function rpcCalls(client, name) {
  return client.calls.filter((call) => call.type === 'rpc' && call.name === name)
}

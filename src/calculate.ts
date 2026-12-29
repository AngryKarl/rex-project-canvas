// A bounded expression tree, evaluated as exact fractions. The input length
// also bounds the total digits in the products of all denominators.
type Fraction = { top: bigint; bottom: bigint }
const limit = 1_000_000_000_000n
const scale = 100_000_000n

function fraction(top: bigint, bottom: bigint): Fraction {
  if (bottom === 0n) throw Error('Division by zero')
  if (bottom < 0n) return fraction(-top, -bottom)
  if (top > limit * bottom || top < -limit * bottom) throw Error('Magnitude exceeds 10^12')
  return { top, bottom }
}

function format({ top, bottom }: Fraction) {
  const scaled = (top < 0n ? -top : top) * scale
  const remainder = scaled % bottom
  const digits = scaled / bottom + (2n * remainder >= bottom ? 1n : 0n)
  const decimals = String(digits % scale)
    .padStart(8, '0')
    .replace(/0+$/, '')
  const sign = top < 0n && digits !== 0n ? '-' : ''
  return {
    value: sign + String(digits / scale) + (decimals ? '.' + decimals : ''),
    rounded: remainder !== 0n,
  }
}

export function calculate(expression: string) {
  if (typeof expression !== 'string' || expression.length > 256) throw Error('Expected up to 256 characters')
  const tokens = expression.match(/\d+(?:\.\d+)?|\.\d+|[^ \t\r\n]/g) ?? []
  let index = 0,
    operations = 0
  function operator() {
    if (++operations > 64) throw Error('Too many operations')
    return tokens[index++]
  }
  function operand(depth: number): Fraction {
    const sign = tokens[index] === '+' || tokens[index] === '-' ? operator() : '+'
    const token = tokens[index++]
    let value: Fraction
    if (token === '(') {
      if (depth >= 16) throw Error('Too many nested parentheses')
      value = sum(depth + 1)
      if (tokens[index++] !== ')') throw Error('Expected closing parenthesis')
    } else {
      if (!token || !/^(?:\d+|\d*\.\d{1,8})$/.test(token))
        throw Error('Expected a decimal with up to 8 fractional digits')
      const [whole, part = ''] = token.split('.')
      value = fraction(BigInt(whole + part), 10n ** BigInt(part.length))
    }
    return sign === '-' ? { top: -value.top, bottom: value.bottom } : value
  }
  function product(depth: number) {
    let a = operand(depth)
    while (tokens[index] === '*' || tokens[index] === '/') {
      const op = operator(),
        b = operand(depth)
      a =
        op === '*'
          ? fraction(a.top * b.top, a.bottom * b.bottom)
          : fraction(a.top * b.bottom, a.bottom * b.top)
    }
    return a
  }
  function sum(depth: number) {
    let a = product(depth)
    while (tokens[index] === '+' || tokens[index] === '-') {
      const op = operator(),
        b = product(depth)
      a = fraction(a.top * b.bottom + (op === '+' ? b.top : -b.top) * a.bottom, a.bottom * b.bottom)
    }
    return a
  }
  const result = sum(0)
  if (index !== tokens.length) throw Error('Unexpected token')
  return format(result)
}

export const calculatorTool = {
  name: 'rex_calculate',
  host: 'independent' as const,
  description:
    'Evaluate decimal arithmetic using + - * / and parentheses only. Use up to 256 characters, 64 operations, 16 levels, 8 fractional digits per number, and absolute values up to 10^12. Results prefixed with ≈ are rounded to eight decimal places.',
  parameters: {
    type: 'object',
    properties: {
      expression: { type: 'string', description: 'Decimal expression such as (18 + 12) * 2.5 - 5' },
    },
    required: ['expression'],
    additionalProperties: false,
  },
  output: {
    schema: {
      type: 'object',
      properties: { value: { type: 'string' }, rounded: { type: 'boolean' } },
      required: ['value', 'rounded'],
      additionalProperties: false,
    },
    render(_args: unknown, result: ReturnType<typeof calculate>) {
      return [{ type: 'text', text: (result.rounded ? '≈ ' : '') + result.value }]
    },
  },
  async execute(args: unknown) {
    if (!args || typeof args !== 'object' || Array.isArray(args) || Reflect.ownKeys(args).length !== 1)
      throw Error('Expected expression only')
    const expression = Object.getOwnPropertyDescriptor(args, 'expression')?.value
    if (typeof expression !== 'string') throw Error('Expected a string expression')
    return calculate(expression)
  },
}

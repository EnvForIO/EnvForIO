/**
 * ESLint rule: what goes into a text of `locales/` is a word or a number.
 *
 * i18next takes anything and writes "[object Object]" for an error or a text
 * that Rust names (`AppError`, `Said`). Those go through `errorText` or
 * `saidText` (`src/api/error-text.ts`) first. Its types cannot say so, as the
 * keys are often built from variables; this looks at the type of each value.
 */
import { ESLintUtils } from '@typescript-eslint/utils'
import ts from 'typescript'

const isObject = type =>
  type.isUnionOrIntersection()
    ? type.types.some(isObject)
    : (type.flags & ts.TypeFlags.Object) !== 0

export default ESLintUtils.RuleCreator.withoutDocs({
  meta: {
    type: 'problem',
    schema: [],
    messages: {
      object:
        '"{{name}}" would read "[object Object]". Use errorText or saidText (@/api/error-text) for what comes from Rust.',
    },
  },
  defaultOptions: [],
  create(context) {
    const services = ESLintUtils.getParserServices(context)
    const check = values => {
      if (values?.type !== 'ObjectExpression') return
      for (const property of values.properties) {
        const isSpread = property.type === 'SpreadElement'
        if (isSpread || !isObject(services.getTypeAtLocation(property.value)))
          continue
        const name = context.sourceCode.getText(property.key)
        context.report({ node: property, messageId: 'object', data: { name } })
      }
    }
    return {
      CallExpression({ callee, arguments: given }) {
        const called =
          callee.type === 'MemberExpression' ? callee.property : callee
        if (called.type === 'Identifier' && called.name === 't') check(given[1])
      },
      // <Trans values={{ ... }} />
      JSXAttribute({ name, value }) {
        if (name.name === 'values' && value?.type === 'JSXExpressionContainer')
          check(value.expression)
      },
    }
  },
})

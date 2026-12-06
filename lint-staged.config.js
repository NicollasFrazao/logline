// Fast first filter on commit; `npm run gate` is the full check.
export default {
  '*.{ts,js,mjs,cjs}': 'eslint --max-warnings 0',
};

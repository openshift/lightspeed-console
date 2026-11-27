import { registerHooks } from 'node:module';

// React 17 has no package exports map, so Node can't resolve the extensionless react/jsx-runtime
// import in the ES modules of some dependencies, such as the @patternfly/react-icons files that
// @patternfly/chatbot requires
registerHooks({
  resolve: (specifier, context, nextResolve) =>
    nextResolve(specifier === 'react/jsx-runtime' ? 'react/jsx-runtime.js' : specifier, context),
});

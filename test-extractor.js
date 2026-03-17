const { extractFilesFromMarkdown } = require('./dist/core/codeExtractor.js');

const markdown = `
# Implementation Report

Here's the implementation following the given specifications:

### src/main/java/ReverseArrayIntegersJava.java
\`\`\`java
package com.example;

public class ReverseArrayIntegersJava {
    public static void main(String[] args) {}
}
\`\`\`

## Shared Build File
Use version 3.2.0 for the plugin.
\`\`\`xml
<project>
  <version>1.0</version>
</project>
\`\`\`

And run with System.out.println which is cool.
\`\`\`bash
echo hello
\`\`\`
`;

const res = extractFilesFromMarkdown(markdown);
console.log(JSON.stringify(res, null, 2));

const line = "### src/main/java/ReverseArrayIntegersJava.java";
const regex = /^(?:File:\s*|#+\s*|\*\*?)(?:[`*]*)([a-zA-Z0-9_./-]{2,}\.[a-zA-Z0-9]{1,10})(?:[`*]*)/i;
console.log(line.match(regex));

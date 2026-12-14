import ReactMarkdown from 'react-markdown'
import remarkGfm from 'remark-gfm'
import { Prism as SyntaxHighlighter } from 'react-syntax-highlighter'
import { oneDark } from 'react-syntax-highlighter/dist/esm/styles/prism'

export default function Markdown({ children }: { children: string }) {
  return (
    <ReactMarkdown
      remarkPlugins={[remarkGfm]}
      components={{
        code(props: any) {
          const { className, children, ...rest } = props
          const match = /language-(\w+)/.exec(className || '')
          const isBlock = String(children).includes('\n')
          if (!isBlock && !match) {
            return <code className="inline-code" {...rest}>{children}</code>
          }
          return (
            <SyntaxHighlighter
              style={oneDark}
              language={match ? match[1] : 'text'}
              PreTag="div"
              customStyle={{ margin: 0, borderRadius: 8, fontSize: 13 }}
            >
              {String(children).replace(/\n$/, '')}
            </SyntaxHighlighter>
          )
        },
        a(props: any) {
          return <a {...props} target="_blank" rel="noopener noreferrer" />
        },
      }}
    >
      {children}
    </ReactMarkdown>
  )
}

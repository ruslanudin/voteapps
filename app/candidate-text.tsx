// Inisial nama dipakai sebagai pengganti foto bila panitia belum mengunggahnya.
export function initialsOf(name: string): string {
  return name
    .split(/\s+/)
    .filter(Boolean)
    .map((word) => word[0])
    .slice(0, 2)
    .join('')
    .toUpperCase()
}

// Teks misi dan program kerja ditulis satu poin per baris, diawali nomor
// ("1. ..."). Baris tanpa nomor di bawah sebuah poin menjadi penjelasannya,
// sehingga baris bernomor tampil tebal sebagai nama program.
function parsePoints(text: string): { title: string; details: string[] }[] {
  const points: { title: string; details: string[] }[] = []
  for (const raw of text.split(/\r?\n/)) {
    const line = raw.trim()
    if (!line) continue
    const numbered = line.match(/^\d+[.)]\s*(.*)$/)
    if (numbered || points.length === 0) {
      points.push({ title: numbered ? numbered[1] : line, details: [] })
    } else {
      points[points.length - 1].details.push(line.replace(/^[-•]\s*/, ''))
    }
  }
  return points
}

export function PointList({ text }: { text: string }) {
  const points = parsePoints(text)
  if (points.length <= 1 && !/^\s*\d+[.)]/.test(text)) return <p>{text}</p>
  return (
    <ol className="point-list">
      {points.map((point, index) => (
        <li key={index}>
          {point.details.length ? <strong>{point.title}</strong> : point.title}
          {point.details.map((detail, detailIndex) => <span key={detailIndex} className="point-detail">{detail}</span>)}
        </li>
      ))}
    </ol>
  )
}

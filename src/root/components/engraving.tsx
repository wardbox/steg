import small from '../../static/stegosaurus-800.webp'
import medium from '../../static/stegosaurus-1600.webp'
import large from '../../static/stegosaurus-2280.webp'

/** O. C. Marsh's stegosaurus, from The Dinosaurs of North America, 1896. */
export function Engraving({
  sizes,
  alt = '',
  className,
}: {
  sizes: string
  alt?: string
  className?: string
}) {
  return (
    <img
      src={medium}
      srcSet={`${small} 800w, ${medium} 1600w, ${large} 2280w`}
      sizes={sizes}
      width={2280}
      height={1376}
      alt={alt}
      className={className}
    />
  )
}

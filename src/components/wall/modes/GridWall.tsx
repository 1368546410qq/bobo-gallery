import { Plate } from "../Plate";
import { useWall } from "../wall-context";

const EAGER_PLATES = 8;

export function GridWall() {
  const { loadedItems, setOpenIndex, toggleLike } = useWall();
  return (
    <div className="wall-frame">
      <div className="wall-grid">
        {loadedItems.map((item, position) => (
          <Plate
            key={item.id}
            item={item}
            index={position + 1}
            eager={position < EAGER_PLATES}
            onOpen={() => setOpenIndex(position)}
            onLike={toggleLike}
          />
        ))}
      </div>
    </div>
  );
}

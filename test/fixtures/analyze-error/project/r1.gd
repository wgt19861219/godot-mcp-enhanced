extends SceneTree

func _init() -> void:
	var node := Node.new()
	print(node.get_node("Missing").name)

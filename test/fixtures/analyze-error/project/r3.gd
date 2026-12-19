extends SceneTree

func _init() -> void:
	var n := Node.new()
	n.free()
	print(n.name)

extends SceneTree

func _init() -> void:
	print(JSON.parse_string("{bad"))

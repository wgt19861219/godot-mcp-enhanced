extends SceneTree

func _init() -> void:
	var scn := load("res://missing_scene.tscn")
	print(scn.instantiate())
